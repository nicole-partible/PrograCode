import type { Example } from '../types'

const inMain = (body: string, before = '', more = '') => `#include <stdio.h>
${more}
${before}int main() {
${body.replace(/^(?=.)/gm, '    ')}    return 0;
}
`

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: inMain(`int prices[] = {12, 5, 8};
int total = 0;

for (int i = 0; i < 3; i++) {
    total = total + prices[i];
}

printf("Total: %d\\n", total);
`),
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: inMain(`int score = 72;

if (score >= 90) {
    printf("Excellent!\\n");
} else if (score >= 60) {
    printf("You passed.\\n");
} else {
    printf("Try again.\\n");
}
`),
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: inMain(`char name[20];
int age;

printf("What's your name? ");
scanf("%19s", name);
printf("How old are you? ");
scanf("%d", &age);
int next_age = age + 1;

printf("Hi %s\\n", name);
printf("Next year you'll be %d\\n", next_age);
`),
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: inMain(`int count = 5;

while (count > 0) {
    printf("%d\\n", count);
    count--;
}

printf("Lift off!\\n");
`),
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: inMain(
      `int room = area(4, 3);
int garden = area(10, 6);
printf("%d\\n", room + garden);
`,
      `int area(int width, int height) {
    int result = width * height;
    return result;
}

`,
    ),
  },
  {
    id: 'pointer',
    title: 'Point to a box',
    code: inMain(
      `int score = 10;
int *p = &score;

*p = 50;
printf("score is now %d\\n", score);

add_bonus(&score);
printf("score is now %d\\n", score);
`,
      `void add_bonus(int *box) {
    *box = *box + 5;
}

`,
    ),
  },
  {
    id: 'letters',
    title: 'Count the letter a',
    code: inMain(
      `char word[] = "banana";
int count = 0;

for (int i = 0; i < strlen(word); i++) {
    if (word[i] == 'a') {
        count++;
    }
}

printf("%s has %d of the letter a\\n", word, count);
`,
      '',
      '#include <string.h>\n',
    ),
  },
]
