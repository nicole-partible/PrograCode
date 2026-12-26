import type { Example } from '../types'

const inMain = (body: string, before = '', top = '') => `${top}public class Main {
${before}    public static void main(String[] args) {
${body.replace(/^(?=.)/gm, '        ')}    }
}
`

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: inMain(`int[] prices = {12, 5, 8};
int total = 0;

for (int price : prices) {
    total = total + price;
}

System.out.println("Total: " + total);
`),
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: inMain(`int score = 72;

if (score >= 90) {
    System.out.println("Excellent!");
} else if (score >= 60) {
    System.out.println("You passed.");
} else {
    System.out.println("Try again.");
}
`),
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: inMain(
      `Scanner scanner = new Scanner(System.in);

System.out.print("What's your name? ");
String name = scanner.nextLine();
System.out.print("How old are you? ");
int age = scanner.nextInt();
int nextAge = age + 1;

System.out.println("Hi " + name);
System.out.println("Next year you'll be " + nextAge);
`,
      '',
      'import java.util.Scanner;\n\n',
    ),
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: inMain(`int count = 5;

while (count > 0) {
    System.out.println(count);
    count--;
}

System.out.println("Lift off!");
`),
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: inMain(
      `int room = area(4, 3);
int garden = area(10, 6);
System.out.println(room + garden);
`,
      `    static int area(int width, int height) {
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
      `String word = "banana";
HashMap<Character, Integer> counts = new HashMap<>();

for (char letter : word.toCharArray()) {
    if (counts.containsKey(letter)) {
        counts.put(letter, counts.get(letter) + 1);
    } else {
        counts.put(letter, 1);
    }
}

System.out.println(counts);
`,
      '',
      'import java.util.HashMap;\n\n',
    ),
  },
  {
    id: 'even',
    title: 'Sort evens from odds',
    code: inMain(
      `ArrayList<Integer> evens = new ArrayList<>();
ArrayList<Integer> odds = new ArrayList<>();

for (int number = 1; number < 9; number++) {
    if (number % 2 == 0) {
        evens.add(number);
    } else {
        odds.add(number);
    }
}

System.out.println(evens);
System.out.println(odds);
`,
      '',
      'import java.util.ArrayList;\n\n',
    ),
  },
]
