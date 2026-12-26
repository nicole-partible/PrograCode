import java.util.*;

public class Main {
    static int factorial(int n) {
        if (n <= 1) {
            return 1;
        }
        return n * factorial(n - 1);
    }

    static double half(int n) {
        return n / 2.0;
    }

    public static void main(String[] args) {
        System.out.println(5 / 2);
        System.out.println(5 / 2.0);
        System.out.println(-7 / 2);
        System.out.println(-7 % 3);
        System.out.println((double) 5 / 2);
        System.out.println((int) 3.99);
        System.out.println((int) -3.99);
        System.out.println((int) 3000000000.0);
        System.out.println(Integer.MAX_VALUE + 1);
        System.out.println(factorial(13));
        long big = 3000000000L * 2;
        System.out.println(big);
        System.out.println(0.1 + 0.2);
        System.out.println(100.0);
        System.out.println(1234567.0);
        System.out.println(12345678.0);
        System.out.println(0.001);
        System.out.println(0.0001);
        System.out.println(1.0 / 3);
        System.out.println(1.0 / 0);
        System.out.println(3.3f);
        System.out.println(1.1f * 1.1f);
        System.out.println(1.1f + 1.1);
        System.out.println('a' + 1);
        System.out.println((char) ('a' + 1));
        System.out.println("a" + 1 + 2);
        System.out.println(1 + 2 + "a");
        System.out.println('a' + "b");
        System.out.println(half(5));
        char c = 'x';
        c++;
        System.out.println(c);
        int total = 10;
        total += 2.7;
        System.out.println(total);
        total *= 1.5;
        System.out.println(total);
        System.out.println(Math.max(3, 7) + " " + Math.min(2.5, 1) + " " + Math.abs(-4) + " " + Math.abs(-4.5));
        System.out.println(Math.pow(2, 10) + " " + Math.sqrt(2) + " " + Math.round(2.5) + " " + Math.round(-2.5));
        System.out.println(Math.floor(2.7) + " " + Math.ceil(2.1));
        System.out.printf("%d %5d|%-5d|%05d%n", 42, 42, 42, 42);
        System.out.printf("%.2f %8.3f %.0f %.2f %.1f%n", 3.14159, 2.71828, 2.5, 1.005, 0.25);
        System.out.printf("%s %10s|%-10s| %c %b %x %,d%%%n", "hi", "right", "left", 'z', true, 255, 1234567);
        System.out.println(String.format("%.3f", 2.0 / 3));
        System.out.println(true && !false || false);
        System.out.println(5 > 3 ? "yes" : "no");
        System.out.println(7 & 3 | 8);
        System.out.println(1 << 5);
        System.out.println(-16 >> 2);
        int i = 5;
        System.out.println(i++ + ++i);
        System.out.println(i);
        final int LIMIT = 3;
        System.out.println(LIMIT);
        System.out.println(1e10 + " " + 1.5e-5 + " " + 123456789.123);
        System.out.println((float) 0.1 + " " + (long) 2.9 + " " + 7 / 2 * 2.0);
        System.out.println(Integer.parseInt("42") + 1);
        System.out.println(Double.parseDouble("2.5") * 2);
    }
}
