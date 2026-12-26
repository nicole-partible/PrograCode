#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <ctype.h>
#include <stdbool.h>


struct Point {
    int x;
    double y;
};

int add(int a, int b);

void swap(int *a, int *b) {
    int temp = *a;
    *a = *b;
    *b = temp;
}

void fill(int nums[], int length, int value) {
    for (int i = 0; i < length; i++) {
        nums[i] = value + i;
    }
}

int total(int *nums, int length) {
    int sum = 0;
    while (length-- > 0) sum += *nums++;
    return sum;
}

struct Point moved(struct Point p) {
    p.x += 10;
    return p;
}

int counter = 0;

int main(void) {
    printf("%d %d %d %d\n", 5 / 2, -7 / 2, -7 % 3, 5 > 3);
    printf("%.2f %f %.0f %.0f %.2f\n", 3.14159, 2.5, 2.5, 3.5, 0.125);
    printf("%5d|%-5d|%05d|%+d|%x|%c|%c|%%\n", 42, 42, 42, 42, 255, 'A', 66);
    printf("%s|%10s|%-10s|%.2s\n", "hi", "right", "left", "cut");
    printf("%g %g %g %e\n", 0.1, 100000.0, 1234567.0, 12345.678);
    int a = 2, b = 3;
    swap(&a, &b);
    printf("%d %d %d\n", a, b, add(a, b));
    int nums[5] = {1, 2};
    printf("%d %d %d\n", nums[0], nums[4], (int)(sizeof(nums) / sizeof(nums[0])));
    fill(nums, 5, 10);
    printf("%d %d\n", total(nums, 5), *(nums + 1));
    int *p = nums;
    p++;
    *p = 99;
    p[1] = 55;
    printf("%d %d %d\n", nums[1], nums[2], (int)(p - nums));
    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
    for (int row = 0; row < 2; row++) {
        for (int col = 0; col < 3; col++) printf("%d ", grid[row][col]);
        printf("\n");
    }
    char name[20] = "Ana";
    printf("%s %d %c %d\n", name, (int)strlen(name), name[1], name[0]);
    strcat(name, " Lee");
    name[0] = 'E';
    printf("%s %d %d\n", name, strcmp("a", "a"), strcmp("a", "b") < 0);
    char copy[20];
    strcpy(copy, name);
    for (int i = 0; copy[i] != '\0'; i++) copy[i] = toupper(copy[i]);
    puts(copy);
    char *word = "text";
    printf("%s %c\n", word, word[2]);
    struct Point here = {1, 2.5};
    struct Point there = moved(here);
    struct Point *q = &here;
    q->y = 7;
    printf("%d %d %.1f\n", here.x, there.x, here.y);
    int age;
    float height;
    char who[10];
    printf("Age and height? ");
    scanf("%d %f", &age, &height);
    printf("Who? ");
    scanf("%s", who);
    printf("%d %.2f %s\n", age, height, who);
    char letter = 'a';
    letter += 2;
    printf("%c %d\n", letter, letter);
    int big = 2147483647;
    unsigned int zero = 0;
    printf("%u\n", zero - 1);
    double third = 1.0 / 3;
    printf("%.10f %d\n", third, (int)(third * 10));
    printf("%.1f %.1f %.1f\n", sqrt(16), pow(2, 3), fabs(-2.5));
    bool ok = 5;
    printf("%d %d\n", ok, !ok);
    static int kept = 4;
    counter += kept;
    printf("%d %d\n", counter, big);
    int i = 0;
    do {
        i++;
        if (i == 2) continue;
        printf("%d", i);
    } while (i < 4);
    printf("\n%d\n", isdigit('5') ? 1 : 0);
    int x = 5;
    x <<= 2;
    printf("%d %d\n", x, x ^ 3);
    printf("%lld\n", 3000000000LL * 3);
    switch (x) {
        case 20: printf("twenty\n");
        case 21: printf("fell through\n"); break;
        default: printf("no\n");
    }
    return 0;
}

int add(int a, int b) {
    return a + b;
}
