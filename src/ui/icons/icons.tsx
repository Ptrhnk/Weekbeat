import {
  Activity,
  Apple,
  Bath,
  Bed,
  Beef,
  Beer,
  Bell,
  Bike,
  Bird,
  Book,
  BookOpen,
  Banknote,
  Bookmark,
  Brain,
  Briefcase,
  BrushCleaning,
  Cake,
  Calendar,
  Camera,
  Car,
  Carrot,
  Cat,
  ChartBar,
  ChartLine,
  Check,
  CheckCheck,
  CircleCheck,
  Clapperboard,
  Clock,
  Cloud,
  Coffee,
  Compass,
  Cookie,
  Croissant,
  Crown,
  CupSoda,
  Disc3,
  Dog,
  Drama,
  Droplet,
  Drum,
  Dumbbell,
  EggFried,
  FileText,
  Film,
  Fish,
  Flag,
  FlagTriangleRight,
  Flame,
  FlaskConical,
  Flower,
  Flower2,
  Folder,
  Gamepad2,
  Gift,
  Globe,
  GraduationCap,
  Guitar,
  HandHeart,
  HandMetal,
  Headphones,
  Heart,
  HeartPulse,
  House,
  IceCreamCone,
  Image,
  Keyboard,
  LampDesk,
  Laptop,
  Leaf,
  Lightbulb,
  Luggage,
  Map,
  Medal,
  Mic,
  Microscope,
  Milk,
  Monitor,
  Moon,
  Mountain,
  MountainSnow,
  Music,
  Music2,
  NotebookPen,
  Paintbrush,
  Palette,
  Palmtree,
  PenLine,
  Pencil,
  Piano,
  Pill,
  Pin,
  Pizza,
  Plane,
  Puzzle,
  Radio,
  Recycle,
  Rocket,
  Sailboat,
  Salad,
  Sandwich,
  Scissors,
  Shirt,
  ShowerHead,
  Smartphone,
  Snowflake,
  Sofa,
  Soup,
  Sparkles,
  Speaker,
  SprayCan,
  Sprout,
  Star,
  Stethoscope,
  Sun,
  Tag,
  Target,
  TentTree,
  Ticket,
  Toilet,
  TrainFront,
  Trash2,
  TreePine,
  Trees,
  Trophy,
  Utensils,
  UtensilsCrossed,
  Volleyball,
  Wallet,
  WashingMachine,
  Waves,
  Wheat,
  Wind,
  Wine,
  Zap,
} from 'lucide-react'
import {
  IconBucketDroplet, IconChecklist, IconChefHat, IconDental, IconMassage, IconRun,
  IconShoppingCart, IconStretching, IconSwimming, IconWalk, IconYoga,
} from '@tabler/icons-react'
import type { ComponentType } from 'react'

/** A renderable icon: Lucide and Tabler components both satisfy it. */
type IconComponent = ComponentType<{ size?: number; strokeWidth?: number }>

export type IconCategory = { name: string; tab: string; icons: string[] }

/** The icon set, grouped into the picker's tabs. Values are Lucide/Tabler names. */
export const ICON_CATEGORIES: IconCategory[] = [
  { name: "Sport", tab: "dumbbell", icons: ["dumbbell", "walk", "run", "yoga", "swimming", "stretching", "bike", "waves", "volleyball", "target", "flag-triangle-right", "mountain", "mountain-snow", "snowflake", "flame", "heart-pulse", "activity", "wind", "tent-tree", "sailboat"] },
  { name: "Mind & Work", tab: "laptop", icons: ["laptop", "monitor", "keyboard", "smartphone", "brain", "book", "banknote", "book-open", "pen-line", "pencil", "graduation-cap", "microscope", "flask-conical", "briefcase", "chart-bar", "chart-line", "folder", "file-text", "lightbulb", "puzzle", "notebook-pen", "checklist"] },
  { name: "Music & Art", tab: "palette", icons: ["piano", "guitar", "hand-metal", "palette", "headphones", "mic", "clapperboard", "drama", "music", "music-2", "drum", "paintbrush", "camera", "gamepad-2", "film", "image", "disc-3", "radio", "speaker", "ticket"] },
  { name: "Food & Drink", tab: "utensils", icons: ["utensils", "utensils-crossed", "coffee", "egg-fried", "salad", "apple", "carrot", "pizza", "beef", "cake", "beer", "wine", "cup-soda", "soup", "sandwich", "croissant", "ice-cream-cone", "cookie", "milk", "wheat", "chef-hat", "shopping-cart"] },
  { name: "Home & Care", tab: "bath", icons: ["bed", "bath", "shower-head", "dental", "washing-machine", "shirt", "pill", "stethoscope", "droplet", "spray-can", "scissors", "sofa", "lamp-desk", "trash-2", "bucket-droplet", "flower", "hand-heart", "massage", "toilet", "house"] },
  { name: "Nature & Travel", tab: "trees", icons: ["sprout", "trees", "tree-pine", "palmtree", "plane", "car", "train-front", "sun", "moon", "cloud", "leaf", "flower-2", "map", "compass", "globe", "bird", "dog", "cat", "fish", "luggage"] },
  { name: "Symbols", tab: "star", icons: ["pin", "star", "heart", "bell", "check", "check-check", "wallet", "calendar", "clock", "gift", "sparkles", "recycle", "zap", "bookmark", "tag", "circle-check", "flag", "rocket", "crown"] },
]

const ICON_MAP: Record<string, IconComponent> = {
  // From Tabler (same outline style as Lucide), for glyphs Lucide lacks.
  'walk': IconWalk,
  'run': IconRun,
  'yoga': IconYoga,
  'swimming': IconSwimming,
  'stretching': IconStretching,
  'dental': IconDental,
  'chef-hat': IconChefHat,
  'shopping-cart': IconShoppingCart,
  'massage': IconMassage,
  'checklist': IconChecklist,
  'bucket-droplet': IconBucketDroplet,
  "dumbbell": Dumbbell,
  "bike": Bike,
  "waves": Waves,
  "medal": Medal,
  "trophy": Trophy,
  "volleyball": Volleyball,
  "target": Target,
  "flag-triangle-right": FlagTriangleRight,
  "mountain": Mountain,
  "mountain-snow": MountainSnow,
  "snowflake": Snowflake,
  "flame": Flame,
  "heart-pulse": HeartPulse,
  "activity": Activity,
  "wind": Wind,
  "tent-tree": TentTree,
  "sailboat": Sailboat,
  "hand-metal": HandMetal,
  "laptop": Laptop,
  "monitor": Monitor,
  "keyboard": Keyboard,
  "smartphone": Smartphone,
  "brain": Brain,
  "book": Book,
  "book-open": BookOpen,
  "pen-line": PenLine,
  "pencil": Pencil,
  "graduation-cap": GraduationCap,
  "microscope": Microscope,
  "flask-conical": FlaskConical,
  "briefcase": Briefcase,
  "chart-bar": ChartBar,
  "chart-line": ChartLine,
  "folder": Folder,
  "file-text": FileText,
  "lightbulb": Lightbulb,
  "puzzle": Puzzle,
  "notebook-pen": NotebookPen,
  "piano": Piano,
  "guitar": Guitar,
  "palette": Palette,
  "headphones": Headphones,
  "mic": Mic,
  "clapperboard": Clapperboard,
  "drama": Drama,
  "music": Music,
  "music-2": Music2,
  "drum": Drum,
  "paintbrush": Paintbrush,
  "camera": Camera,
  "gamepad-2": Gamepad2,
  "film": Film,
  "image": Image,
  "disc-3": Disc3,
  "radio": Radio,
  "speaker": Speaker,
  "ticket": Ticket,
  "utensils": Utensils,
  "utensils-crossed": UtensilsCrossed,
  "coffee": Coffee,
  "egg-fried": EggFried,
  "salad": Salad,
  "apple": Apple,
  "carrot": Carrot,
  "pizza": Pizza,
  "beef": Beef,
  "cake": Cake,
  "beer": Beer,
  "wine": Wine,
  "cup-soda": CupSoda,
  "soup": Soup,
  "sandwich": Sandwich,
  "croissant": Croissant,
  "ice-cream-cone": IceCreamCone,
  "cookie": Cookie,
  "milk": Milk,
  "wheat": Wheat,
  "bed": Bed,
  "bath": Bath,
  "shower-head": ShowerHead,
  "washing-machine": WashingMachine,
  "shirt": Shirt,
  "pill": Pill,
  "stethoscope": Stethoscope,
  "droplet": Droplet,
  "spray-can": SprayCan,
  "scissors": Scissors,
  "sofa": Sofa,
  "lamp-desk": LampDesk,
  "trash-2": Trash2,
  "flower": Flower,
  "hand-heart": HandHeart,
  "brush-cleaning": BrushCleaning,
  "toilet": Toilet,
  "house": House,
  "sprout": Sprout,
  "trees": Trees,
  "tree-pine": TreePine,
  "palmtree": Palmtree,
  "plane": Plane,
  "car": Car,
  "train-front": TrainFront,
  "sun": Sun,
  "moon": Moon,
  "cloud": Cloud,
  "leaf": Leaf,
  "flower-2": Flower2,
  "map": Map,
  "compass": Compass,
  "globe": Globe,
  "bird": Bird,
  "dog": Dog,
  "cat": Cat,
  "fish": Fish,
  "luggage": Luggage,
  "pin": Pin,
  "star": Star,
  "heart": Heart,
  "bell": Bell,
  "check": Check,
  "check-check": CheckCheck,
  "wallet": Wallet,
  "calendar": Calendar,
  "clock": Clock,
  "gift": Gift,
  "sparkles": Sparkles,
  "recycle": Recycle,
  "zap": Zap,
  "banknote": Banknote,
  "bookmark": Bookmark,
  "tag": Tag,
  "circle-check": CircleCheck,
  "flag": Flag,
  "rocket": Rocket,
  "crown": Crown,
}

/** The icon a new activity gets when nothing has been picked or suggested. */
export function defaultIcon(): string {
  return ICON_CATEGORIES[0]!.icons[0]!
}

/**
 * Keyword → icon, so typing an activity's name can suggest a matching glyph.
 */
const KEYWORDS: { words: string[]; icon: string }[] = [
  { words: ['wake', 'morning', 'sunrise'], icon: 'sun' },
  { words: ["walk", "stroll"], icon: "walk" },
  { words: ["run", "jog", "running", "sprint"], icon: "run" },
  { words: ['gym', 'workout', 'exercise', 'lift', 'strength', 'training'], icon: 'dumbbell' },
  { words: ['yoga', 'stretch', 'meditate', 'meditation', 'mindful'], icon: 'yoga' },
  { words: ['bike', 'cycle', 'cycling'], icon: 'bike' },
  { words: ['swim', 'swimming', 'pool'], icon: 'swimming' },
  { words: ['climb', 'climbing', 'bouldering'], icon: 'mountain' },
  { words: ['ski', 'skiing'], icon: 'snowflake' },
  { words: ['breakfast'], icon: 'egg-fried' },
  { words: ['lunch', 'dinner', 'meal', 'eat', 'food', 'dining', 'supper'], icon: 'utensils' },
  { words: ['cook', 'cooking', 'kitchen'], icon: 'chef-hat' },
  { words: ['coffee', 'espresso', 'latte'], icon: 'coffee' },
  { words: ['tea'], icon: 'coffee' },
  { words: ['water', 'drink', 'hydrate'], icon: 'cup-soda' },
  { words: ['snack'], icon: 'cookie' },
  { words: ['shop', 'shopping', 'groceries', 'store'], icon: 'shopping-cart' },
  { words: ['work', 'office', 'job'], icon: 'briefcase' },
  { words: ['meeting', 'call', 'phone'], icon: 'smartphone' },
  { words: ['email', 'inbox'], icon: 'laptop' },
  { words: ['code', 'coding', 'program', 'dev', 'develop'], icon: 'laptop' },
  { words: ['study', 'school', 'class', 'learn', 'homework', 'lesson'], icon: 'graduation-cap' },
  { words: ['read', 'reading', 'book'], icon: 'book' },
  { words: ['write', 'writing', 'journal', 'notes', 'note'], icon: 'notebook-pen' },
  { words: ['piano'], icon: 'piano' },
  { words: ['guitar'], icon: 'guitar' },
  { words: ['music', 'song', 'listen'], icon: 'music' },
  { words: ['art', 'paint', 'draw', 'drawing', 'painting'], icon: 'palette' },
  { words: ['game', 'gaming', 'play', 'games'], icon: 'gamepad-2' },
  { words: ['chess'], icon: 'puzzle' },
  { words: ['tv', 'movie', 'film', 'watch', 'cinema'], icon: 'film' },
  { words: ['sleep', 'nap', 'rest', 'bedtime'], icon: 'bed' },
  { words: ['shower'], icon: 'shower-head' },
  { words: ['bath', 'bathe'], icon: 'bath' },
  { words: ["teeth", "dental", "toothbrush", "brush teeth"], icon: "dental" },
  { words: ['clean', 'cleaning', 'tidy', 'mop', 'sweep', 'chores'], icon: 'bucket-droplet' },
  { words: ['task', 'todo', 'chores', 'errand', 'checklist'], icon: 'checklist' },
  { words: ['spa', 'massage'], icon: 'massage' },
  { words: ['laundry', 'wash', 'washing'], icon: 'washing-machine' },
  { words: ['medicine', 'pill', 'meds', 'vitamins'], icon: 'pill' },
  { words: ['doctor', 'health', 'appointment', 'dentist'], icon: 'stethoscope' },
  { words: ['pet', 'dog', 'walk dog'], icon: 'dog' },
  { words: ['cat'], icon: 'cat' },
  { words: ['garden', 'plant', 'plants', 'water plants'], icon: 'sprout' },
  { words: ['money', 'budget', 'finance', 'ynab', 'bank', 'pay', 'bills'], icon: 'banknote' },
  { words: ['relax', 'chill', 'beach', 'vacation', 'holiday'], icon: 'palmtree' },
  { words: ['travel', 'trip', 'flight', 'fly', 'plane'], icon: 'plane' },
  { words: ['drive', 'car', 'commute'], icon: 'car' },
  { words: ['train'], icon: 'train-front' },
  { words: ['soccer', 'football', 'ball'], icon: 'volleyball' },
  { words: ['gift', 'birthday', 'present'], icon: 'gift' },
  { words: ['plan', 'schedule', 'calendar'], icon: 'calendar' },
  { words: ['star', 'favorite', 'favourite', 'important'], icon: 'star' },
  { words: ['fire', 'streak'], icon: 'flame' },
]

/** True for a name the icon set can render. */
export function isIconName(name: string): boolean {
  return name in ICON_MAP
}

/** A keyword matches a word as itself or with a plural "s". */
const sameWord = (word: string, keyword: string) => word === keyword || word === `${keyword}s`

/**
 * Suggest an icon for a typed activity name. Matches the whole text then the
 * last word against the keyword list (either as a prefix of the other), then
 * falls back to an icon whose own name the text prefixes. Null when nothing fits.
 *
 * Prefixes suit typing, where "cof" should already offer coffee. A finished
 * name pasted from Claude needs `wholeWords`: there, prefixes turn "Cardio"
 * into a car and "Skills" into skiing.
 */
export function suggestIcon(text: string, options: { wholeWords?: boolean } = {}): string | null {
  const q = text.trim().toLowerCase()
  if (!q) return null
  const tokens = q.split(/\s+/)
  const last = tokens[tokens.length - 1] ?? q

  if (options.wholeWords) {
    for (const entry of KEYWORDS) {
      for (const w of entry.words) if (w.includes(' ') && q.includes(w)) return entry.icon
    }
    // Last word first: the activity is usually the noun at the end ("Morning
    // run" is a run, not a sunrise).
    const words = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean).reverse()
    for (const word of words) {
      for (const entry of KEYWORDS) if (entry.words.some((w) => sameWord(word, w))) return entry.icon
      for (const cat of ICON_CATEGORIES) {
        for (const name of cat.icons) if (sameWord(word, name)) return name
      }
    }
    return null
  }

  for (const cand of [q, last]) {
    if (!cand) continue
    for (const entry of KEYWORDS) {
      for (const w of entry.words) {
        if (w.startsWith(cand) || cand.startsWith(w)) return entry.icon
      }
    }
  }

  for (const cat of ICON_CATEGORIES) {
    for (const name of cat.icons) {
      if (name.startsWith(last) || name.replace(/-/g, '').startsWith(last)) return name
    }
  }
  return null
}

/** Every icon in the picker, in its browsing order. */
const ALL_ICONS = ICON_CATEGORIES.flatMap((c) => c.icons)

/**
 * Icons for a search box: keywords that start with the query ("gym" finds the
 * dumbbell), then icons whose name holds it ("pian" finds the piano).
 */
export function searchIcons(query: string): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const found = new Set<string>()
  for (const entry of KEYWORDS) {
    if (entry.words.some((w) => w.startsWith(q))) found.add(entry.icon)
  }
  for (const name of ALL_ICONS) {
    if (name.includes(q) || name.replace(/-/g, ' ').includes(q)) found.add(name)
  }
  return [...found].filter(isIconName)
}

/**
 * A short row of icons that fit an activity's name: the single best guess
 * first, then matches for each word, the last word (usually the activity) leading.
 */
export function suggestIcons(name: string, limit = 8): string[] {
  const found = new Set<string>()
  const best = suggestIcon(name, { wholeWords: true })
  if (best) found.add(best)
  const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).reverse()
  for (const word of words) for (const icon of searchIcons(word)) found.add(icon)
  return [...found].slice(0, limit)
}

/**
 * Renders an activity's icon in currentColor.
 *
 * An unknown name falls back to rendering the string itself. That is not a
 * feature — it is what keeps emoji saved before the icon set went monochrome
 * still showing something instead of vanishing.
 */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const Glyph = ICON_MAP[name]
  if (!Glyph) return <span style={{ fontSize: size * 0.85, lineHeight: 1 }}>{name}</span>
  return <Glyph size={size} strokeWidth={2} />
}
