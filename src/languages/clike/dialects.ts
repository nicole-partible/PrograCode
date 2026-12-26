/** What sets Java, C, C++ and C# apart, as far as reading and running a beginner's program goes. */
export interface Dialect {
  id: 'java' | 'c' | 'cpp' | 'csharp'
  name: string
  /** Types that are words of the language. */
  types: Set<string>
  textType: string | null
  boolType: string
  keywords: Set<string>
}

const words = (text: string) => new Set(text.trim().split(/\s+/))
const shared = 'if else for while do switch case default break continue return true false new class struct const static void int long short char float double'

export const dialects: Record<Dialect['id'], Dialect> = {
  java: {
    id: 'java',
    name: 'Java',
    types: words('int long short byte char float double boolean void var'),
    textType: 'String',
    boolType: 'boolean',
    keywords: words(`${shared} byte boolean var public private protected final import package this null try catch finally throw throws extends implements interface instanceof String`),
  },
  c: {
    id: 'c',
    name: 'C',
    types: words('int long short char float double void unsigned signed size_t bool FILE'),
    textType: null,
    boolType: 'bool',
    keywords: words(`${shared} unsigned signed size_t bool typedef enum sizeof NULL include define goto`),
  },
  cpp: {
    id: 'cpp',
    name: 'C++',
    types: words('int long short char float double void unsigned signed size_t bool string auto vector map unordered_map'),
    textType: 'string',
    boolType: 'bool',
    keywords: words(`${shared} unsigned signed size_t bool string auto vector map using namespace std nullptr public private sizeof include try catch throw this and or not`),
  },
  csharp: {
    id: 'csharp',
    name: 'C#',
    types: words('int long short byte char float double decimal bool string void var object uint'),
    textType: 'string',
    boolType: 'bool',
    keywords: words(`${shared} byte decimal bool string var object uint using namespace public private protected internal readonly foreach in out ref null try catch finally throw this is get set`),
  },
}
