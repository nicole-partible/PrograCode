"""Runs a learner's program and writes down what happened at every step.

Each step says which line ran, what every variable held afterwards, and, where it
helps, the line's expression with the real values filled in.
"""

import ast
import builtins
import contextlib
import copy
import io
import json
import os
import random
import shutil
import sys
import tempfile
import time
import types

PROGRAM = "<program>"
MAX_ITEMS = 24
MAX_DEPTH = 3
MAX_TEXT = 80
MAX_FRAMES = 8
MAX_OUTPUT = 20_000
# How often a run types by itself, so a program that never stops asking still ends.
MOST_TYPED = 40

SIMPLE = (int, float, bool, str, complex, type(None))
COMPREHENSIONS = (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
HIDDEN = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)


class Stop(BaseException):
    """Ends the program early. Not an Exception, so `except Exception` can't swallow it."""


class Output(io.StringIO):
    def __init__(self, recorder):
        super().__init__()
        self.recorder = recorder
        self.length = 0

    def write(self, text):
        self.length += len(text)
        if self.length > MAX_OUTPUT:
            self.recorder.stop("output")
        self.recorder.wrote(text)
        return super().write(text)


def cut(text):
    return text if len(text) <= MAX_TEXT else text[: MAX_TEXT - 1] + "…"


def safe_repr(value):
    try:
        return cut(repr(value))
    except Exception:
        return f"<{type(value).__name__}>"


def encode(value, depth=0):
    kind = type(value)
    name = kind.__name__
    if kind in SIMPLE:
        return {"kind": "atom", "type": name, "text": safe_repr(value)}
    if kind in (list, tuple, set, frozenset):
        if depth >= MAX_DEPTH:
            return {"kind": "atom", "type": name, "text": "…"}
        items = []
        for item in value:
            if len(items) == MAX_ITEMS:
                break
            items.append(encode(item, depth + 1))
        return {"kind": "list", "type": name, "items": items, "more": len(value) - len(items), "id": id(value)}
    is_own = getattr(kind, "__module__", None) == "__main__" and hasattr(value, "__dict__")
    if isinstance(value, dict) or is_own:
        if depth >= MAX_DEPTH:
            return {"kind": "atom", "type": name, "text": "…"}
        pairs = value if isinstance(value, dict) else vars(value)
        entries = []
        for key, item in pairs.items():
            if len(entries) == MAX_ITEMS:
                break
            label = key if is_own else safe_repr(key)
            entries.append([label, encode(item, depth + 1)])
        return {"kind": "object" if is_own else "dict", "type": name, "entries": entries, "more": len(pairs) - len(entries), "id": id(value)}
    return {"kind": "atom", "type": name, "text": safe_repr(value)}


def show(value):
    """An encoded value as one short piece of text."""
    if value["kind"] == "atom":
        return value["text"]
    if value["kind"] == "list":
        left, right = {"list": "[]", "tuple": "()"}.get(value["type"], "{}")
        inside = ", ".join(show(item) for item in value["items"])
        return cut(left + inside + (", …" if value["more"] else "") + right)
    inside = ", ".join(f"{key}: {show(item)}" for key, item in value["entries"])
    return cut("{" + inside + "}") if value["kind"] == "dict" else value["type"]


def is_plain(value, depth=0):
    if type(value) in SIMPLE:
        return True
    if type(value) in (list, tuple) and depth < 2 and len(value) <= 8:
        return all(is_plain(item, depth + 1) for item in value)
    return False


class FillIn(ast.NodeTransformer):
    """Swaps names for the values they hold, so `score > 5` can be shown as `7 > 5`."""

    def __init__(self, frame):
        self.frame = frame
        self.changed = False

    def visit(self, node):
        # These have names of their own, or don't read well with values dropped in.
        if isinstance(node, (*COMPREHENSIONS, ast.Lambda, ast.JoinedStr, ast.NamedExpr)):
            return node
        return super().visit(node)

    def visit_Name(self, node):
        if not isinstance(node.ctx, ast.Load):
            return node
        scope = self.frame.f_locals if node.id in self.frame.f_locals else self.frame.f_globals
        if node.id not in scope or not is_plain(scope[node.id]):
            return node
        value = scope[node.id]
        text = safe_repr(value)
        if type(value) in (int, float) and value < 0:
            text = f"({text})"
        self.changed = True
        return ast.Name(id=text, ctx=ast.Load())


def fill_in(node, frame):
    """Returns the expression as written, and with its values filled in."""
    source = ast.unparse(node)
    filler = FillIn(frame)
    filled = ast.unparse(filler.visit(copy.deepcopy(node)))
    return cut(source), cut(filled) if filler.changed and filled != source else None


def fill_in_statement(statement, frame):
    if isinstance(statement, (ast.If, ast.While)):
        return fill_in(statement.test, frame)
    if isinstance(statement, (ast.Assign, ast.Return)) and statement.value is not None:
        return fill_in(statement.value, frame)
    if isinstance(statement, ast.AugAssign):
        left = copy.deepcopy(statement.target)
        for node in ast.walk(left):
            if hasattr(node, "ctx"):
                node.ctx = ast.Load()
        return fill_in(ast.BinOp(left=left, op=statement.op, right=statement.value), frame)
    if isinstance(statement, ast.For):
        return cut(ast.unparse(statement.iter)), None
    if isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
        call = statement.value
        if isinstance(call.func, ast.Name) and call.func.id == "print" and len(call.args) == 1:
            return fill_in(call.args[0], frame)
        return fill_in(call, frame)
    return None, None


def is_shown(code):
    """Whether this is the program, or a function in it, and not a lambda or something from a toolkit."""
    return code.co_filename == PROGRAM and (code.co_name == "<module>" or not code.co_name.startswith("<"))


class Recorder:
    def __init__(self, tree, inputs, steps=1000, seconds=5.0, once=False, typing=None):
        self.inputs = inputs
        self.max_steps = steps
        # Writes each line down only the first time it runs, which is enough to know what was in the boxes.
        self.once = once
        # For a run nobody is watching: what to type at each line that asks. When a line asks again, it gets the next one.
        self.typing = typing or {}
        self.turns = {}
        self.seen = set()
        self.waiting = set()
        self.busy = {}
        self.deadline = time.monotonic() + seconds
        self.events = []
        self.output = Output(self)
        self.typed = []
        self.used = 0
        self.stopped = None
        self.question = ""
        self.asks = None
        self.truncated = False
        self.serials = {}
        self.next_serial = 0
        self.last = {}
        self.raising = set()
        self.statements = {}
        self.has_comprehension = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.stmt):
                self.add_statement(node)

    def add_statement(self, node):
        body = getattr(node, "body", None)
        end = max(node.lineno, body[0].lineno - 1) if body else node.end_lineno
        for line in range(node.lineno, end + 1):
            self.statements.setdefault(line, node)
        if any(isinstance(inner, COMPREHENSIONS) for inner in ast.walk(node)):
            self.has_comprehension.add(node.lineno)

    def stop(self, reason):
        self.stopped = reason
        raise Stop(reason)

    def input(self, prompt=""):
        self.output.write(str(prompt))
        line = sys._getframe(1).f_lineno
        line = self.statements[line].lineno if line in self.statements else line
        answer = self.inputs[self.used] if self.used < len(self.inputs) else self.typed_by_itself(line)
        if answer is None:
            self.question, self.asks = str(prompt), line
            self.stop("input")
        self.used += 1
        start = self.output.length
        self.output.write(answer + "\n")
        self.typed.append([start, start + len(answer)])
        return answer

    def typed_by_itself(self, line):
        choices = self.typing.get(str(line))
        if not choices or self.used >= MOST_TYPED:
            return None
        turn = self.turns.get(line, 0)
        self.turns[line] = turn + 1
        return choices[turn % len(choices)]

    def wrote(self, text):
        """Puts what lands on the screen down to the line that's busy."""
        frame = sys._getframe(2)
        while frame is not None and not is_shown(frame.f_code):
            frame = frame.f_back
        entry = self.busy.get(id(frame))
        if entry is not None:
            entry["wrote"] = entry.get("wrote", "") + text

    def is_news(self, event, line, serial):
        if not self.once or event == "end":
            return True
        is_new = (event, line) not in self.seen
        # The step after a new one shows what that one changed.
        is_next = serial in self.waiting
        self.waiting.discard(serial)
        if is_new:
            self.seen.add((event, line))
            self.waiting.add(serial)
        return is_new or is_next

    def trace(self, frame, event, arg):
        code = frame.f_code
        if code.co_filename != PROGRAM:
            return None
        is_module = code.co_name == "<module>"
        # Lambdas, generators and class bodies would add steps a learner never wrote.
        if not is_module and (code.co_name.startswith("<") or not code.co_flags & 0x1):
            return None
        if time.monotonic() > self.deadline:
            self.stop("time")

        key = id(frame)
        if event == "call":
            self.serials[key] = self.next_serial
            self.next_serial += 1
            self.last.pop(key, None)
            self.raising.discard(key)
            if not is_module:
                self.record(frame, "call", code.co_firstlineno)
        elif event == "line":
            self.raising.discard(key)
            self.line(frame, key)
        elif event == "exception":
            self.raising.add(key)
        elif event == "return":
            if is_module:
                self.record(frame, "end", frame.f_lineno, failed=key in self.raising)
            elif key not in self.raising:
                self.record(frame, "return", frame.f_lineno, value=show(encode(arg)))
        return self.trace

    def line(self, frame, key):
        statement = self.statements.get(frame.f_lineno)
        line = statement.lineno if statement else frame.f_lineno
        last_line, last_position = self.last.get(key, (None, -1))
        self.last[key] = (line, frame.f_lasti)
        if line == last_line:
            # Still the same statement, spread over lines or looping inside a comprehension.
            # Jumping backwards otherwise means a one-line loop body is running again.
            if line in self.has_comprehension or frame.f_lasti > last_position:
                return
        self.record(frame, "line", line, statement=statement)

    def record(self, frame, event, line, statement=None, **extra):
        self.busy.pop(id(frame), None)
        serial = self.serials[id(frame)]
        if not self.is_news(event, line, serial):
            return
        # One extra event is kept, because it holds the result of the last step.
        if len(self.events) > self.max_steps:
            self.truncated = True
            return
        entry = {"event": event, "line": line, "frame": serial, "out": self.output.length, **extra}
        entry["func"] = None if frame.f_code.co_name == "<module>" else frame.f_code.co_name
        entry["frames"], entry["hidden"] = self.snapshot(frame)
        if statement is not None:
            try:
                entry["expr"], entry["filled"] = fill_in_statement(statement, frame)
            except Exception:
                entry["expr"], entry["filled"] = None, None
        if event == "line":
            self.busy[id(frame)] = entry
        self.events.append(entry)

    def snapshot(self, frame):
        stack = []
        while frame is not None:
            if is_shown(frame.f_code):
                stack.append(frame)
            frame = frame.f_back
        hidden = max(0, len(stack) - MAX_FRAMES)
        shown = stack[: MAX_FRAMES - 1] + stack[-1:] if hidden else stack
        frames = []
        for item in reversed(shown):
            variables = [
                [name, encode(value)]
                for name, value in list(item.f_locals.items())
                if not name.startswith("__") and not name.startswith(".") and not isinstance(value, HIDDEN)
            ]
            name = item.f_code.co_name
            frames.append({"id": self.serials.get(id(item), 0), "name": None if name == "<module>" else name, "vars": variables})
        return frames, hidden

    def steps(self):
        steps = []
        rounds = {}
        previous_line = {}
        for index, event in enumerate(self.events):
            if event["event"] == "end" or len(steps) == self.max_steps:
                break
            after = self.events[index + 1] if index + 1 < len(self.events) else None
            state = after or event
            step = {
                "event": event["event"],
                "line": event["line"],
                "func": event["func"],
                "frames": state["frames"],
                "hidden": state["hidden"],
                "out": after["out"] if after else self.output.length,
                "expr": event.get("expr"),
                "filled": event.get("filled"),
                "value": event.get("value"),
                "wrote": event.get("wrote"),
            }
            if event["event"] == "line":
                statement = self.statements.get(event["line"])
                serial = event["frame"]
                if isinstance(statement, (ast.If, ast.While, ast.For)):
                    step["outcome"] = self.outcome(index, statement)
                if isinstance(statement, (ast.While, ast.For)):
                    came_from = previous_line.get(serial)
                    inside = came_from is not None and statement.body[0].lineno <= came_from <= statement.end_lineno
                    key = (serial, statement.lineno)
                    count = rounds.get(key, 0) if inside else 0
                    rounds[key] = count + 1 if step["outcome"] else count
                    step["round"] = rounds[key]
                if after and after["frame"] == serial:
                    step["value"] = self.stored(statement, after)
                previous_line[serial] = event["line"]
            steps.append(step)
        return steps

    def outcome(self, index, statement):
        """Whether an if, while or for went into its block, judged by where the program went next."""
        frame = self.events[index]["frame"]
        for event in self.events[index + 1 :]:
            if event["frame"] != frame:
                continue
            if event["event"] == "line":
                line = event["line"]
                if statement.body[0].lineno == statement.lineno:
                    return None
                return statement.body[0].lineno <= line <= statement.body[-1].end_lineno
            return None if event.get("failed") else False
        return None

    @staticmethod
    def stored(statement, after):
        target = None
        if isinstance(statement, ast.Assign) and len(statement.targets) == 1:
            target = statement.targets[0]
        elif isinstance(statement, (ast.AugAssign, ast.For)):
            target = statement.target
        if not isinstance(target, ast.Name):
            return None
        for name, value in after["frames"][-1]["vars"]:
            if name == target.id:
                return show(value)
        return None


def syntax_problem(error):
    return {"type": type(error).__name__, "message": getattr(error, "msg", None) or str(error), "line": getattr(error, "lineno", None)}


def runtime_problem(error):
    line = None
    trace = error.__traceback__
    while trace is not None:
        if trace.tb_frame.f_code.co_filename == PROGRAM:
            line = trace.tb_lineno
        trace = trace.tb_next
    return {"type": type(error).__name__, "message": str(error), "line": line}


# Ways out of the program: into the page, and onto the internet.
OUTSIDE = ("js", "pyodide_js", "pyodide.http")


class TryingOut:
    """A program that's only being tried out gets a copy of the files and can't reach the page, so it leaves nothing behind."""

    def __enter__(self):
        self.home = os.getcwd()
        self.folder = tempfile.mkdtemp()
        shutil.copytree(self.home, self.folder, dirs_exist_ok=True)
        os.chdir(self.folder)
        self.outside = {name: sys.modules[name] for name in OUTSIDE if name in sys.modules}
        sys.modules.update(dict.fromkeys(OUTSIDE))

    def __exit__(self, *problem):
        os.chdir(self.home)
        shutil.rmtree(self.folder, ignore_errors=True)
        for name in OUTSIDE:
            del sys.modules[name]
        sys.modules.update(self.outside)


def run(source, inputs_json, seed, limits_json="{}"):
    empty = {"status": "error", "steps": [], "output": "", "typed": [], "question": "", "truncated": False, "error": None}
    try:
        tree = ast.parse(source, PROGRAM)
        code = compile(tree, PROGRAM, "exec")
    except (SyntaxError, ValueError, RecursionError) as error:
        return json.dumps({**empty, "error": syntax_problem(error)})

    recorder = Recorder(tree, json.loads(inputs_json), **json.loads(limits_json))
    tools = dict(vars(builtins))
    tools["input"] = recorder.input
    space = {"__name__": "__main__", "__builtins__": tools}
    error = None
    saved = sys.stdout, sys.stderr, time.sleep
    # The step player sets the pace, so real waiting would only use up the time limit.
    sys.stdout, sys.stderr, time.sleep = recorder.output, recorder.output, lambda seconds: None
    random.seed(seed)
    try:
        with TryingOut() if recorder.once else contextlib.nullcontext():
            sys.settrace(recorder.trace)
            exec(code, space)
    except Stop:
        pass
    except SystemExit:
        pass
    except BaseException as problem:
        sys.settrace(None)
        error = runtime_problem(problem)
    finally:
        sys.settrace(None)
        sys.stdout, sys.stderr, time.sleep = saved

    status = "done"
    if recorder.stopped == "input":
        status = "input"
    elif recorder.stopped:
        status = "stopped"
    elif error:
        status = "error"
    return json.dumps(
        {
            "status": status,
            "reason": recorder.stopped if status == "stopped" else None,
            "steps": recorder.steps(),
            "output": recorder.output.getvalue(),
            "typed": recorder.typed,
            "question": recorder.question,
            "asks": recorder.asks,
            "truncated": recorder.truncated,
            "error": error,
        }
    )
