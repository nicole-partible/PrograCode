#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
#include <iomanip>
#include <cmath>
#include <stdexcept>
using namespace std;

class Account {
private:
    double balance = 0;
public:
    string owner;
    Account(string name, double start) {
        owner = name;
        balance = start;
    }
    void deposit(double amount) {
        if (amount <= 0) throw invalid_argument("bad amount");
        balance += amount;
    }
    double getBalance() const { return balance; }
};

struct Point {
    int x;
    int y;
};

void twice(int& n) { n *= 2; }
void byCopy(vector<int> v) { v.push_back(1); }
void byRef(vector<int>& v) { v.push_back(1); }
int sum(const vector<int>& v) {
    int total = 0;
    for (int n : v) total += n;
    return total;
}

int main() {
    cout << 5 / 2 << " " << 5 / 2.0 << " " << 1.0 / 3 << " " << 1234567.0 << " " << 100000.0 << " " << 0.00001 << endl;
    cout << true << " " << (5 > 3) << " " << 'a' << " " << 'a' + 1 << " " << char('a' + 1) << "\n";
    cout << fixed << setprecision(2) << 3.14159 << " " << 2.0 << " " << 2.5f << endl;
    cout << setw(6) << 42 << "|" << setw(6) << "ab" << "|" << 7 << endl;

    string name = "Ana";
    string full = name + " " + "Lee";
    full += '!';
    full[0] = 'E';
    cout << full << " " << full.length() << " " << full.substr(1, 3) << " " << full.find("Lee") << " " << (full.find("zz") == string::npos) << endl;
    cout << (name == "Ana") << (name < "Bob") << name.empty() << name.at(1) << name.back() << endl;
    cout << to_string(42) + "!" << " " << to_string(1.5) << " " << stoi("12") + 1 << " " << stod("2.5") * 2 << endl;

    vector<int> nums = {5, 3, 9};
    nums.push_back(1);
    sort(nums.begin(), nums.end());
    for (int n : nums) cout << n << " ";
    cout << nums.size() << " " << nums.front() << " " << nums.back() << endl;
    reverse(nums.begin(), nums.end());
    nums.pop_back();
    vector<int> copy = nums;
    copy[0] = 100;
    byCopy(nums);
    byRef(nums);
    cout << nums[0] << " " << copy[0] << " " << nums.size() << " " << sum(nums) << endl;
    for (int& n : nums) n += 1;
    for (size_t i = 0; i < nums.size(); i++) cout << nums[i] << (i + 1 < nums.size() ? ", " : "\n");
    nums.erase(nums.begin() + 1);
    nums.insert(nums.begin(), 42);
    cout << nums[0] << nums[1] << nums[2] << endl;
    vector<vector<int>> grid(2, vector<int>(3, 7));
    grid[1][2] = 0;
    cout << grid[1][1] << grid[1][2] << grid.size() << endl;

    map<string, int> ages;
    ages["Zed"] = 5;
    ages["Ana"] = 9;
    ages["Ben"]++;
    for (const auto& pair : ages) cout << pair.first << "=" << pair.second << " ";
    cout << ages.size() << ages.count("Ana") << ages.count("No") << endl;

    int n = 4;
    twice(n);
    int& alias = n;
    alias++;
    int* p = &n;
    *p += 1;
    cout << n << " " << *p << endl;
    Point a = {1, 2};
    Point b = a;
    b.x = 50;
    Point* q = &a;
    q->y = 9;
    cout << a.x << a.y << b.x << endl;

    Account acc("Ana", 10.5);
    acc.deposit(4.25);
    Account other = acc;
    other.deposit(100);
    cout << acc.owner << " " << acc.getBalance() << " " << other.getBalance() << endl;
    try {
        acc.deposit(-1);
    } catch (const invalid_argument& e) {
        cout << "caught " << e.what() << endl;
    }
    try {
        cout << nums.at(10);
    } catch (const exception& e) {
        cout << e.what() << endl;
    }
    try {
        throw 5;
    } catch (int code) {
        cout << "code " << code << endl;
    }

    int age;
    string word, line;
    cout << "Age? ";
    cin >> age >> word;
    getline(cin, line);
    cout << age + 1 << word << "[" << line << "]" << endl;
    getline(cin, line);
    cout << "[" << line << "]" << endl;
    auto x = 2.5;
    const int big = 7;
    cout << x * big << " " << max(3, 9) << min(2, 1) << " " << abs(-3) << " " << pow(2, 3) << " " << sqrt(9.0) << endl;
    cout << (int)x << endl;
    return 0;
}
