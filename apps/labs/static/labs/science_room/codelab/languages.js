// Dillər: ad, fayl, CodeMirror rejimi, girinti və boş redaktorun başlanğıc kodu.
export const LANGUAGES = {
    python: {name: "Python", file: "main.py", mode: "python", indent: 4, starter: "# Girişi oxuyun və cavabı çap edin\n"},
    javascript: {name: "JavaScript", file: "main.js", mode: "javascript", indent: 2,
        starter: "const lines = require(\"fs\").readFileSync(0, \"utf8\").split(\"\\n\");\n\n// lines[0] — girişin birinci sətri\n"},
    cpp: {name: "C++", file: "main.cpp", mode: "text/x-c++src", indent: 4,
        starter: "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n"},
    java: {name: "Java", file: "Main.java", mode: "text/x-java", indent: 4,
        starter: "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        \n    }\n}\n"},
};
export const FREE_STARTERS = {
    python: "ad = input()\nprint(\"Salam,\", ad)\n",
    javascript: "const lines = require(\"fs\").readFileSync(0, \"utf8\").split(\"\\n\");\nconsole.log(\"Salam, \" + lines[0]);\n",
    cpp: "#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string ad;\n    getline(cin, ad);\n    cout << \"Salam, \" << ad << endl;\n    return 0;\n}\n",
    java: "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        String ad = in.nextLine();\n        System.out.println(\"Salam, \" + ad);\n    }\n}\n",
};
export const starterFor = (task, lang) => (task === "free" ? FREE_STARTERS : {})[lang] ?? LANGUAGES[lang].starter;
