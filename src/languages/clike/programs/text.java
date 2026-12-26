import java.util.Scanner;

class Dog {
    private String name;
    int age = 1;
    static int made = 0;

    Dog(String name) {
        this.name = name;
        made++;
    }

    Dog(String name, int age) {
        this.name = name;
        this.age = age;
        made++;
    }

    String getName() {
        return name;
    }

    void birthday() {
        age++;
        System.out.println(name + " is now " + age);
    }

    @Override
    public String toString() {
        return "Dog(" + name + ")";
    }
}

public class Main {
    static String shout(String text) {
        return text.toUpperCase() + "!";
    }

    static void risky(int n) {
        if (n > 1) {
            throw new IllegalArgumentException("too big: " + n);
        }
        System.out.println("ok " + n);
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        System.out.print("Name? ");
        String name = scanner.nextLine();
        System.out.print("Age? ");
        int age = scanner.nextInt();
        double height = scanner.nextDouble();
        String rest = scanner.nextLine();
        String word = scanner.next();
        System.out.println(name + " " + (age + 1) + " " + height + " [" + rest + "] " + word);

        String text = "Hello, World";
        System.out.println(text.length() + " " + text.charAt(4) + " " + text.substring(7) + " " + text.substring(0, 5));
        System.out.println(text.indexOf("World") + " " + text.indexOf('z') + " " + text.contains("lo") + " " + text.replace('l', 'L'));
        System.out.println(shout("hi") + " " + "  trim ".trim() + "|" + " a".isBlank() + " " + "".isEmpty());
        System.out.println(name.equals("Ana") + " " + "a".equalsIgnoreCase("A") + " " + "apple".compareTo("banana"));
        System.out.println("Ana" == "Ana");
        System.out.println(name == "Ana");
        for (String part : "a,b,,c,,".split(",")) System.out.print("<" + part + ">");
        System.out.println();
        for (String part : "one two  three".split(" ")) System.out.print("<" + part + ">");
        System.out.println();
        System.out.println("ab".repeat(3) + String.join("-", "x", "y", "z") + String.valueOf(5));
        String reversed = "";
        for (int i = text.length() - 1; i >= 0; i--) {
            reversed += text.charAt(i);
        }
        System.out.println(reversed);

        Dog rex = new Dog("Rex");
        Dog old = new Dog("Old", 12);
        rex.birthday();
        old.age += 2;
        System.out.println(rex + " " + old.age + " " + Dog.made + " " + rex.getName());
        Dog other = rex;
        other.age = 50;
        System.out.println(rex.age + " " + (rex == other) + " " + rex.equals(old));

        for (int n = 1; n < 3; n++) {
            try {
                risky(n);
            } catch (IllegalArgumentException e) {
                System.out.println("caught " + e.getMessage());
            } finally {
                System.out.println("done " + n);
            }
        }
        try {
            int[] small = new int[2];
            small[2] = 1;
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
        try {
            System.out.println("abc".charAt(5));
        } catch (Exception e) {
            System.out.println(e);
        }
        try {
            System.out.println(Integer.parseInt("12a"));
        } catch (NumberFormatException e) {
            System.out.println(e.getMessage());
        }
        try {
            System.out.println(10 / (age - age));
        } catch (ArithmeticException e) {
            System.out.println(e);
        }
        switch (age % 3) {
            case 0:
                System.out.println("zero");
            case 1:
                System.out.println("one");
                break;
            default:
                System.out.println("other");
        }
        switch (word) {
            case "hey":
                System.out.println("greeting");
                break;
            case "bye":
                System.out.println("leaving");
        }
        int tries = 0;
        do {
            tries++;
            if (tries == 2) continue;
            if (tries == 4) break;
            System.out.print(tries + " ");
        } while (tries < 10);
        System.out.println(tries);
    }
}
