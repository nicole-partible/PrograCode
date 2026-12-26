import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;

public class Main {
    static void addOne(int[] nums) {
        for (int i = 0; i < nums.length; i++) {
            nums[i]++;
        }
    }

    static int sum(ArrayList<Integer> list) {
        int total = 0;
        for (int n : list) total += n;
        return total;
    }

    public static void main(String[] args) {
        int[] nums = {5, 3, 9};
        addOne(nums);
        System.out.println(Arrays.toString(nums));
        Arrays.sort(nums);
        System.out.println(Arrays.toString(nums) + " " + nums.length);
        int[] same = nums;
        same[0] = 100;
        System.out.println(nums[0]);
        int[][] grid = new int[2][3];
        grid[1][2] = 7;
        for (int[] row : grid) {
            for (int cell : row) {
                System.out.print(cell + " ");
            }
            System.out.println();
        }
        double[] empty = new double[2];
        String[] names = new String[2];
        System.out.println(empty[0] + " " + names[1]);

        ArrayList<Integer> list = new ArrayList<>();
        list.add(4);
        list.add(8);
        list.add(1);
        list.add(1, 99);
        System.out.println(list + " " + list.size() + " " + sum(list));
        list.remove(0);
        list.remove(Integer.valueOf(1));
        list.set(0, 5);
        System.out.println(list + " " + list.contains(8) + " " + list.indexOf(8) + " " + list.isEmpty());
        Collections.sort(list);
        Collections.reverse(list);
        System.out.println(list + " " + Collections.max(list));

        HashMap<String, Integer> ages = new HashMap<>();
        String[] people = {"Ana", "Ben", "Carla", "Dmitri", "Eve", "Farah", "Gus", "Hana", "Ivan", "Jo", "Kim", "Lee", "Mona", "Nia"};
        for (String person : people) {
            ages.put(person, person.length());
        }
        System.out.println(ages);
        ages.put("Ana", ages.get("Ana") + 10);
        System.out.println(ages.get("Ana") + " " + ages.get("Zed") + " " + ages.getOrDefault("Zed", 0) + " " + ages.containsKey("Ben"));
        for (var entry : ages.entrySet()) {
            if (entry.getValue() > 4) System.out.println(entry.getKey() + " -> " + entry.getValue());
        }
        for (String key : ages.keySet()) System.out.print(key + ",");
        System.out.println();
        HashMap<Integer, String> byNumber = new HashMap<>();
        for (int i = 20; i > 0; i -= 3) byNumber.put(i, "n" + i);
        System.out.println(byNumber);
        byNumber.remove(20);
        System.out.println(byNumber.size() + " " + byNumber.values());
        HashMap<Character, Integer> letters = new HashMap<>();
        for (char c : "banana".toCharArray()) letters.put(c, letters.getOrDefault(c, 0) + 1);
        System.out.println(letters);
    }
}
