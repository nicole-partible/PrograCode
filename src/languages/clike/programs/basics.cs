using System;
using System.Collections.Generic;
using System.Linq;

Console.WriteLine(5 / 2);
Console.WriteLine(5 / 2.0);
Console.WriteLine(5.0);
Console.WriteLine(0.1 + 0.2);
Console.WriteLine(1.0 / 3);
Console.WriteLine(1e15 + " " + 123456789012345.0 + " " + 1234567890123456.0 + " " + 1e16);
Console.WriteLine(0.0001 + " " + 0.00001 + " " + 0.000012345);
Console.WriteLine(3.3f + " " + 1.1f * 1.1f + " " + 12345678f + " " + 1.5e10f);
Console.WriteLine(19.99m * 3 + " " + 1.50m + " " + 10m / 3 + " " + 10m / 4 + " " + (1.1m + 2));
Console.WriteLine(true + " " + (5 > 3) + " " + 'a' + 1 + " " + ('a' + 1) + " " + (char)('a' + 1));
Console.WriteLine($"{3.14159:F2} {1234.5:N2} {42:D5} {255:X} {0.256:P1} {2.5:F0} {0.125:F2} {1.005:F2} {5:0.00} {1234567:N0} {3.10:0.##}");
Console.WriteLine($"[{42,6}] [{"ab",-5}] [{3.14159,8:F2}] {{x}} {1 + 2} {(5 > 3 ? "yes" : "no")}");
Console.WriteLine("{0} and {1:F1}, {0}", "a", 2.55);
Console.WriteLine(int.MaxValue + " " + (int)3.99 + " " + (int)-3.99 + " " + Convert.ToInt32(2.5) + " " + Convert.ToInt32(3.5) + " " + -7 / 2 + " " + -7 % 3);
Console.WriteLine(Math.Max(3, 7) + " " + Math.Min(2.5, 1) + " " + Math.Abs(-4) + " " + Math.Pow(2, 10) + " " + Math.Sqrt(16) + " " + Math.Round(2.5) + " " + Math.Round(3.14159, 2) + " " + Math.Floor(2.7) + " " + Math.Ceiling(2.1));

int[] nums = { 5, 3, 9 };
int[] same = nums;
same[0] = 100;
Array.Sort(nums);
Console.WriteLine(string.Join(", ", nums) + " " + nums.Length + " " + nums.Sum() + " " + nums.Max() + " " + nums.Average());
Console.WriteLine(nums);
var list = new List<int> { 4, 8, 1 };
list.Add(7);
list.Insert(1, 99);
list.Remove(8);
list.RemoveAt(0);
Console.WriteLine(string.Join(",", list) + " " + list.Count + " " + list.Contains(7) + " " + list.IndexOf(7) + " " + list[0]);
list.Sort();
list.Reverse();
foreach (var n in list) Console.Write(n + " ");
Console.WriteLine();
Console.WriteLine(list);

var ages = new Dictionary<string, int> { ["Zed"] = 5, ["Ana"] = 9 };
ages["Ben"] = 7;
ages["Ana"] += 1;
foreach (var pair in ages) Console.Write($"{pair.Key}={pair.Value} ");
Console.WriteLine(ages.Count + " " + ages.ContainsKey("Ana"));
foreach (string key in ages.Keys) Console.Write(key);
Console.WriteLine();

string text = "Hello, World";
Console.WriteLine(text.Length + " " + text[4] + " " + text.Substring(7) + " " + text.Substring(0, 5) + " " + text.IndexOf("World") + " " + text.ToUpper() + " " + text.Replace("l", "L"));
Console.WriteLine(text.Contains("lo") + " " + text.StartsWith("He") + " " + "  x ".Trim() + "|" + "7".PadLeft(3, '0') + " " + string.IsNullOrEmpty(""));
foreach (char c in "abc") Console.Write(c + "-");
Console.WriteLine();
Console.WriteLine(string.Join("|", "a,b,,c".Split(',')));

int Add(int a, int b)
{
    return a + b;
}
static string Greet(string who)
{
    return $"Hi {who}";
}
Console.WriteLine(Add(2, 3) + Greet("Ana"));

var rex = new Dog("Rex") { Age = 3 };
rex.Birthday();
Dog other = rex;
other.Age = 50;
Console.WriteLine($"{rex.Name} {rex.Age} {rex} {Dog.Made}");
Spot a = new Spot();
a.X = 5;
Spot b = a;
b.X = 9;
Console.WriteLine(a.X + " " + b.X);

try
{
    int zero = 0;
    Console.WriteLine(10 / zero);
}
catch (DivideByZeroException e)
{
    Console.WriteLine(e.Message);
}
try
{
    Console.WriteLine(int.Parse("12a"));
}
catch (FormatException e)
{
    Console.WriteLine(e.Message);
}
try
{
    Console.WriteLine(nums[3]);
}
catch (Exception e)
{
    Console.WriteLine(e.Message);
}
finally
{
    Console.WriteLine("done");
}
try
{
    Console.WriteLine(ages["Nobody"]);
}
catch (KeyNotFoundException e)
{
    Console.WriteLine(e.Message);
}
try
{
    throw new InvalidOperationException("mine");
}
catch (Exception e)
{
    Console.WriteLine(e.Message);
}

Console.Write("Name? ");
string? name = Console.ReadLine();
Console.Write("Age? ");
int age = int.Parse(Console.ReadLine()!);
Console.WriteLine($"{name} {age + 1}");
string? nothing = null;
Console.WriteLine("[" + nothing + "] " + (nothing ?? "none") + " " + (nothing == null));
switch (age)
{
    case 12:
        Console.WriteLine("twelve");
        break;
    default:
        Console.WriteLine("other");
        break;
}
int count = 0;
while (true)
{
    count++;
    if (count == 2) continue;
    if (count > 4) break;
    Console.Write(count);
}
Console.WriteLine();

class Dog
{
    public static int Made = 0;
    public string Name { get; set; }
    public int Age { get; set; } = 1;
    public Dog(string name)
    {
        Name = name;
        Made++;
    }
    public void Birthday()
    {
        Age++;
        Console.WriteLine($"{Name} is now {Age}");
    }
}

struct Spot
{
    public int X;
}
