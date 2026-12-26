export interface Example {
  id: string
  title: string
  code: string
  /** Answers used when the examples are tested. */
  answers?: string[]
}

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: `prices = [12, 5, 8]
total = 0

for price in prices:
    total = total + price

print("Total:", total)
`,
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: `score = 72

if score >= 90:
    print("Excellent!")
elif score >= 60:
    print("You passed.")
else:
    print("Try again.")
`,
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: `name = input("What's your name? ")
age = int(input("How old are you? "))
next_age = age + 1

print("Hi", name)
print("Next year you'll be", next_age)
`,
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: `count = 5

while count > 0:
    print(count)
    count -= 1

print("Lift off!")
`,
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: `def area(width, height):
    result = width * height
    return result

room = area(4, 3)
garden = area(10, 6)
print(room + garden)
`,
  },
  {
    id: 'letters',
    title: 'Count letters',
    code: `word = "banana"
counts = {}

for letter in word:
    if letter in counts:
        counts[letter] += 1
    else:
        counts[letter] = 1

print(counts)
`,
  },
  {
    id: 'even',
    title: 'Sort evens from odds',
    code: `evens = []
odds = []

for number in range(1, 9):
    if number % 2 == 0:
        evens.append(number)
    else:
        odds.append(number)

print(evens)
print(odds)
`,
  },
]
