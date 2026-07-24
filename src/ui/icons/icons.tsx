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
  Bookmark,
  Brain,
  Briefcase,
  Brush,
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
  Footprints,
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
  Key,
  KeyRound,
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
  PersonStanding,
  Piano,
  Pill,
  Pin,
  Pizza,
  Plane,
  Plug,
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
import type { ComponentType } from 'react'
import type { IconStyle } from '@/domain/types'

/** A renderable icon: Lucide components and the custom SVGs below both satisfy it. */
type IconComponent = ComponentType<{ size?: number; strokeWidth?: number }>

/** Lucide has no toothbrush; a matching line glyph (24-grid, currentColor stroke). */
function Toothbrush({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="5" width="6" height="5" rx="1.5" />
      <path d="M12 10v10" />
      <path d="M10.5 5V3" />
      <path d="M12 5V2.5" />
      <path d="M13.5 5V3" />
    </svg>
  )
}

/** Lucide has no meditation pose; a seated cross-legged figure line glyph. */
function Meditation({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M12 7.5v4.5" />
      <path d="M5 18a7 5 0 0 1 14 0z" />
      <path d="M12 12l-4.5 3.5" />
      <path d="M12 12l4.5 3.5" />
    </svg>
  )
}

/** Lucide has no sink; a basin-with-faucet line glyph (alt for cleaning teeth). */
function Sink({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 11h16" />
      <path d="M6 11v1a6 6 0 0 0 12 0v-1" />
      <path d="M12 11V6a2 2 0 0 1 2-2h1" />
    </svg>
  )
}

/** Lucide has no skate; an inline-skate line glyph (boot over a wheel frame). */
function InlineSkate({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 4h4v6h5a1 1 0 0 1 1 1v3H6z" />
      <path d="M7 15.5h9" />
      <circle cx="8" cy="18" r="1.5" />
      <circle cx="12" cy="18" r="1.5" />
      <circle cx="15.5" cy="18" r="1.5" />
    </svg>
  )
}

export type IconCategory = { name: string; tab: string; icons: string[] }

/** Monochrome Lucide icons, grouped into the picker's tabs. Values are Lucide names. */
export const MONO_CATEGORIES: IconCategory[] = [
  { name: "Sport", tab: "dumbbell", icons: ["dumbbell", "footprints", "person-standing", "inline-skate", "bike", "waves", "medal", "trophy", "volleyball", "target", "flag-triangle-right", "mountain", "mountain-snow", "snowflake", "flame", "heart-pulse", "activity", "wind", "tent-tree", "sailboat"] },
  { name: "Mind & Work", tab: "laptop", icons: ["laptop", "monitor", "keyboard", "smartphone", "brain", "meditation", "book", "book-open", "pen-line", "pencil", "graduation-cap", "microscope", "flask-conical", "briefcase", "chart-bar", "chart-line", "folder", "file-text", "lightbulb", "puzzle", "notebook-pen"] },
  { name: "Music & Art", tab: "palette", icons: ["piano", "guitar", "hand-metal", "palette", "headphones", "mic", "clapperboard", "drama", "music", "music-2", "drum", "paintbrush", "camera", "gamepad-2", "film", "image", "brush", "disc-3", "radio", "speaker", "ticket"] },
  { name: "Food & Drink", tab: "utensils", icons: ["utensils", "utensils-crossed", "coffee", "egg-fried", "salad", "apple", "carrot", "pizza", "beef", "cake", "beer", "wine", "cup-soda", "soup", "sandwich", "croissant", "ice-cream-cone", "cookie", "milk", "wheat"] },
  { name: "Home & Care", tab: "bath", icons: ["bed", "bath", "shower-head", "toothbrush", "sink", "washing-machine", "shirt", "pill", "stethoscope", "droplet", "spray-can", "scissors", "sofa", "lamp-desk", "trash-2", "flower", "hand-heart", "toilet", "plug", "key-round", "house"] },
  { name: "Nature & Travel", tab: "trees", icons: ["sprout", "trees", "tree-pine", "palmtree", "plane", "car", "train-front", "sun", "moon", "cloud", "leaf", "flower-2", "map", "compass", "globe", "bird", "dog", "cat", "fish", "luggage"] },
  { name: "Symbols", tab: "star", icons: ["pin", "star", "heart", "bell", "check", "check-check", "key", "wallet", "calendar", "clock", "gift", "sparkles", "recycle", "zap", "bookmark", "tag", "circle-check", "flag", "rocket", "crown"] },
]

/** Colourful emoji, the original set. Values are the emoji themselves. */
export const COLOR_CATEGORIES: IconCategory[] = [
  { name: "Sport", tab: "🏃", icons: ["🏃", "🚶", "🧘", "🏋️", "🚴", "🏊", "⚽", "🎾", "🎿", "⛸️", "🛼", "🧗", "🤸", "🥊", "🏀", "⚾", "🏐", "🏓", "🏸", "🥋", "🏄", "🚣", "🏇", "🤾", "⛳"] },
  { name: "Mind & Work", tab: "💻", icons: ["💻", "🧠", "🪷", "📚", "✍️", "📖", "📝", "🎓", "🔬", "🧪", "💼", "📊", "📈", "🖥️", "⌨️", "📱", "♟️", "🧩", "💡", "🗒️", "🗂️"] },
  { name: "Music & Art", tab: "🎨", icons: ["🎹", "🎸", "🎨", "🎧", "🎤", "🎬", "🎭", "🎻", "🥁", "🎺", "🎷", "🪕", "🎼", "🖌️", "📷", "🎮", "🕹️", "🪘"] },
  { name: "Food & Drink", tab: "🍽️", icons: ["🍳", "🍽️", "☕", "🥗", "🛒", "🍎", "🥑", "🍕", "🍜", "🍰", "🍺", "🍷", "🧋", "🥤", "🍫", "🥪", "🥘", "🍲", "🫖", "🥐"] },
  { name: "Home & Care", tab: "🛁", icons: ["😴", "🛁", "🚿", "🧹", "🧺", "🛏️", "🪥", "💊", "🩺", "🧴", "🧼", "🧽", "🪒", "💅", "🧖", "🛋️", "🕯️", "🧵"] },
  { name: "Nature & Travel", tab: "🌱", icons: ["🌱", "🏖️", "✈️", "🐕", "🐈", "🌳", "🌊", "⛰️", "🏕️", "🚗", "🚆", "🚲", "🌸", "☀️", "🌙", "🔥", "🐾", "🗺️", "🧭", "🏔️"] },
  { name: "Symbols", tab: "⭐", icons: ["📌", "⭐", "❤️", "🔔", "✅", "🎯", "🔑", "💰", "📅", "⏰", "🎁", "🏆", "🔮", "💤", "♻️", "🚩", "⚡", "🌟", "❗", "✔️"] },
]

const ICON_MAP: Record<string, IconComponent> = {
  'toothbrush': Toothbrush,
  'sink': Sink,
  'meditation': Meditation,
  'inline-skate': InlineSkate,
  "dumbbell": Dumbbell,
  "footprints": Footprints,
  "person-standing": PersonStanding,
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
  "brush": Brush,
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
  "plug": Plug,
  "key-round": KeyRound,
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
  "key": Key,
  "wallet": Wallet,
  "calendar": Calendar,
  "clock": Clock,
  "gift": Gift,
  "sparkles": Sparkles,
  "recycle": Recycle,
  "zap": Zap,
  "bookmark": Bookmark,
  "tag": Tag,
  "circle-check": CircleCheck,
  "flag": Flag,
  "rocket": Rocket,
  "crown": Crown,
}

/** The category set for a given style. */
export function iconCategories(style: IconStyle): IconCategory[] {
  return style === 'mono' ? MONO_CATEGORIES : COLOR_CATEGORIES
}

/** The default icon a new template gets under a given style. */
export function defaultIcon(style: IconStyle): string {
  return iconCategories(style)[0]!.icons[0]!
}

/**
 * Renders a template's icon. A known Lucide name renders the line glyph in
 * currentColor; anything else (an emoji) renders as text. So a template shows
 * its stored icon regardless of the current style toggle.
 */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const Glyph = ICON_MAP[name]
  if (!Glyph) return <span className="icon-emoji">{name}</span>
  return <Glyph size={size} strokeWidth={2} />
}
