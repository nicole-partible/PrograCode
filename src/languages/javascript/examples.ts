import type { Example } from '../types'

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: `const prices = [12, 5, 8];
let total = 0;

for (const price of prices) {
    total = total + price;
}

console.log("Total:", total);
`,
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: `const score = 72;

if (score >= 90) {
    console.log("Excellent!");
} else if (score >= 60) {
    console.log("You passed.");
} else {
    console.log("Try again.");
}
`,
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: `const name = prompt("What's your name?");
const age = Number(prompt("How old are you?"));
const nextAge = age + 1;

console.log("Hi", name);
console.log("Next year you'll be", nextAge);
`,
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: `let count = 5;

while (count > 0) {
    console.log(count);
    count--;
}

console.log("Lift off!");
`,
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: `function area(width, height) {
    const result = width * height;
    return result;
}

const room = area(4, 3);
const garden = area(10, 6);
console.log(room + garden);
`,
  },
  {
    id: 'letters',
    title: 'Count letters',
    code: `const word = "banana";
const counts = {};

for (const letter of word) {
    if (letter in counts) {
        counts[letter] += 1;
    } else {
        counts[letter] = 1;
    }
}

console.log(counts);
`,
  },
  {
    id: 'even',
    title: 'Sort evens from odds',
    code: `const evens = [];
const odds = [];

for (let number = 1; number < 9; number++) {
    if (number % 2 === 0) {
        evens.push(number);
    } else {
        odds.push(number);
    }
}

console.log(evens);
console.log(odds);
`,
  },
]
