import type { Example } from '../types'

export const examples: Example[] = [
  {
    id: 'total',
    title: 'Add up a list',
    code: `int[] prices = { 12, 5, 8 };
int total = 0;

foreach (int price in prices)
{
    total = total + price;
}

Console.WriteLine("Total: " + total);
`,
  },
  {
    id: 'grade',
    title: 'Pass or try again',
    code: `int score = 72;

if (score >= 90)
{
    Console.WriteLine("Excellent!");
}
else if (score >= 60)
{
    Console.WriteLine("You passed.");
}
else
{
    Console.WriteLine("Try again.");
}
`,
  },
  {
    id: 'greeting',
    title: 'Ask for a name and age',
    code: `Console.Write("What's your name? ");
string name = Console.ReadLine();
Console.Write("How old are you? ");
int age = int.Parse(Console.ReadLine());
int nextAge = age + 1;

Console.WriteLine($"Hi {name}");
Console.WriteLine($"Next year you'll be {nextAge}");
`,
    answers: ['Ana', '12'],
  },
  {
    id: 'countdown',
    title: 'Count down',
    code: `int count = 5;

while (count > 0)
{
    Console.WriteLine(count);
    count--;
}

Console.WriteLine("Lift off!");
`,
  },
  {
    id: 'function',
    title: 'Make your own command',
    code: `int Area(int width, int height)
{
    int result = width * height;
    return result;
}

int room = Area(4, 3);
int garden = Area(10, 6);
Console.WriteLine(room + garden);
`,
  },
  {
    id: 'letters',
    title: 'Count letters',
    code: `string word = "banana";
Dictionary<char, int> counts = new Dictionary<char, int>();

foreach (char letter in word)
{
    if (counts.ContainsKey(letter))
    {
        counts[letter] += 1;
    }
    else
    {
        counts[letter] = 1;
    }
}

foreach (var pair in counts)
{
    Console.WriteLine($"{pair.Key}: {pair.Value}");
}
`,
  },
  {
    id: 'even',
    title: 'Sort evens from odds',
    code: `List<int> evens = new List<int>();
List<int> odds = new List<int>();

for (int number = 1; number < 9; number++)
{
    if (number % 2 == 0)
    {
        evens.Add(number);
    }
    else
    {
        odds.Add(number);
    }
}

Console.WriteLine(string.Join(", ", evens));
Console.WriteLine(string.Join(", ", odds));
`,
  },
]
