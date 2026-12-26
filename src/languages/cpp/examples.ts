import type { Example } from '../types'

const inMain = (body: string, before = '', more = '') => `#include <iostream>
${more}using namespace std;

${before}int main() {
${body.replace(/^(?=.)/gm, '    ')}    return 0;
}
`

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: inMain(
      `vector<int> prices = {12, 5, 8};
int total = 0;

for (int price : prices) {
    total = total + price;
}

cout << "Total: " << total << endl;
`,
      '',
      '#include <vector>\n',
    ),
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: inMain(`int score = 72;

if (score >= 90) {
    cout << "Excellent!" << endl;
} else if (score >= 60) {
    cout << "You passed." << endl;
} else {
    cout << "Try again." << endl;
}
`),
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: inMain(`string name;
int age;

cout << "What's your name? ";
cin >> name;
cout << "How old are you? ";
cin >> age;
int nextAge = age + 1;

cout << "Hi " << name << endl;
cout << "Next year you'll be " << nextAge << endl;
`),
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: inMain(`int count = 5;

while (count > 0) {
    cout << count << endl;
    count--;
}

cout << "Lift off!" << endl;
`),
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: inMain(
      `int room = area(4, 3);
int garden = area(10, 6);
cout << room + garden << endl;
`,
      `int area(int width, int height) {
    int result = width * height;
    return result;
}

`,
    ),
  },
  {
    id: 'letters',
    title: 'Count letters',
    code: inMain(
      `string word = "banana";
map<char, int> counts;

for (char letter : word) {
    counts[letter]++;
}

for (auto pair : counts) {
    cout << pair.first << ": " << pair.second << endl;
}
`,
      '',
      '#include <map>\n',
    ),
  },
  {
    id: 'even',
    title: 'Sort evens from odds',
    code: inMain(
      `vector<int> evens;
vector<int> odds;

for (int number = 1; number < 9; number++) {
    if (number % 2 == 0) {
        evens.push_back(number);
    } else {
        odds.push_back(number);
    }
}

cout << "Evens: " << evens.size() << endl;
cout << "Odds: " << odds.size() << endl;
`,
      '',
      '#include <vector>\n',
    ),
  },
]
