import "server-only";
import type { FoodUnit } from "@/lib/shared/food-log";

/**
 * The dish table: nutrition per 100 g (or 100 ml) and the weight of one
 * household unit, for common Indian and gym foods.
 *
 * STARTER VALUES, NOT YET REVIEWED. These are typical home-recipe figures
 * written for the beta. Every dish has `reviewed: false` until someone checks
 * it against a licensed source (IFCT 2017 / INDB, or a dietitian). While a dish
 * is unreviewed, entries that match it are still marked "estimated", so the
 * app never presents these numbers as more exact than they are. Flip
 * `reviewed` to true per dish after checking it.
 *
 * Adding a dish: give it a stable lowercase id (never reuse or rename one;
 * saved entries keep it in `source`), the names people type (aliases, Hinglish
 * included), the per-100 values, and the grams of each unit people use for it.
 */

export type Dish = {
  id: string;
  name: string;
  aliases: string[];
  /** kcal, protein, carbs, fat, fibre per 100 g (or 100 ml for drinks). */
  per100: [kcal: number, protein: number, carbs: number, fat: number, fiber: number];
  /** Grams (or ml) of one unit of this dish. The first unit is the default. */
  units: Partial<Record<FoodUnit, number>>;
  reviewed: boolean;
};

// Shorthands for common unit sets (grams of one unit).
const BOWL = { katori: 150, bowl: 200, g: 1 };
const RICE = { katori: 150, cup: 160, bowl: 200, plate: 250, g: 1 };
const DRINK = { glass: 250, cup: 200, ml: 1 };

export const DISHES: Dish[] = [
  // Breads
  { id: "roti", name: "Roti", aliases: ["chapati", "chapatti", "phulka", "fulka", "rotis", "chapathi"], per100: [300, 9.5, 49, 7, 5], units: { piece: 40, g: 1 }, reviewed: false },
  { id: "paratha", name: "Plain paratha", aliases: ["parantha", "paratha", "plain paratha"], per100: [330, 7, 45, 13, 4], units: { piece: 80, g: 1 }, reviewed: false },
  { id: "aloo-paratha", name: "Aloo paratha", aliases: ["aloo parantha", "potato paratha"], per100: [260, 6, 36, 10, 3.5], units: { piece: 120, g: 1 }, reviewed: false },
  { id: "thepla", name: "Thepla", aliases: ["methi thepla"], per100: [300, 8, 42, 11, 5], units: { piece: 40, g: 1 }, reviewed: false },
  { id: "bread-white", name: "White bread", aliases: ["bread", "white bread", "toast"], per100: [265, 9, 49, 3.2, 2.7], units: { slice: 25, piece: 25, g: 1 }, reviewed: false },
  { id: "bread-brown", name: "Brown bread", aliases: ["brown bread", "whole wheat bread", "multigrain bread"], per100: [250, 10, 43, 3.5, 6], units: { slice: 28, piece: 28, g: 1 }, reviewed: false },

  // Rice and one-pot
  { id: "rice", name: "Rice", aliases: ["white rice", "steamed rice", "plain rice", "chawal", "chaawal", "boiled rice"], per100: [130, 2.7, 28, 0.3, 0.4], units: RICE, reviewed: false },
  { id: "jeera-rice", name: "Jeera rice", aliases: ["jeera rice", "cumin rice"], per100: [160, 3, 30, 3.5, 0.6], units: RICE, reviewed: false },
  { id: "brown-rice", name: "Brown rice", aliases: ["brown rice"], per100: [112, 2.6, 23, 0.9, 1.8], units: RICE, reviewed: false },
  { id: "chicken-biryani", name: "Chicken biryani", aliases: ["biryani", "chicken biriyani", "biriyani"], per100: [180, 9, 22, 6.5, 1], units: { plate: 350, katori: 150, bowl: 250, g: 1 }, reviewed: false },
  { id: "veg-pulao", name: "Veg pulao", aliases: ["pulao", "veg biryani", "pulav", "vegetable pulao"], per100: [160, 3.5, 25, 5, 1.5], units: { plate: 300, katori: 150, bowl: 250, g: 1 }, reviewed: false },
  { id: "khichdi", name: "Khichdi", aliases: ["khichri", "khichadi"], per100: [120, 4.5, 20, 2.5, 2.5], units: { bowl: 250, katori: 150, plate: 300, g: 1 }, reviewed: false },
  { id: "curd-rice", name: "Curd rice", aliases: ["dahi chawal", "thayir sadam"], per100: [120, 3.5, 18, 3.5, 0.5], units: { bowl: 250, katori: 150, plate: 300, g: 1 }, reviewed: false },
  { id: "veg-fried-rice", name: "Veg fried rice", aliases: ["fried rice"], per100: [170, 3.5, 27, 5.5, 1.5], units: { plate: 300, bowl: 250, g: 1 }, reviewed: false },

  // Dals and curries
  { id: "dal", name: "Dal", aliases: ["dal tadka", "daal", "dhal", "toor dal", "arhar dal", "yellow dal", "moong dal", "dal fry"], per100: [110, 6, 15, 3, 3.5], units: BOWL, reviewed: false },
  { id: "dal-makhani", name: "Dal makhani", aliases: ["dal makhni", "maa ki dal"], per100: [160, 6, 14, 9, 4], units: BOWL, reviewed: false },
  { id: "rajma", name: "Rajma", aliases: ["rajma masala", "rajma curry", "kidney beans"], per100: [125, 6.5, 17, 3.5, 5], units: BOWL, reviewed: false },
  { id: "chole", name: "Chole", aliases: ["chana masala", "chhole", "chickpea curry", "chana"], per100: [150, 7, 20, 5, 6], units: BOWL, reviewed: false },
  { id: "sambar", name: "Sambar", aliases: ["sambhar"], per100: [65, 3, 9, 2, 2.5], units: BOWL, reviewed: false },
  { id: "rasam", name: "Rasam", aliases: [], per100: [30, 1, 5, 0.8, 0.6], units: BOWL, reviewed: false },
  { id: "kadhi", name: "Kadhi", aliases: ["kadhi pakora", "kadi"], per100: [90, 3, 8, 5, 0.5], units: BOWL, reviewed: false },
  { id: "paneer-bhurji", name: "Paneer bhurji", aliases: ["paneer bhurjee"], per100: [220, 13, 6, 16, 1], units: { katori: 150, plate: 200, bowl: 200, g: 1 }, reviewed: false },
  { id: "palak-paneer", name: "Palak paneer", aliases: ["saag paneer"], per100: [150, 7, 6, 11, 2], units: BOWL, reviewed: false },
  { id: "paneer-butter-masala", name: "Paneer butter masala", aliases: ["paneer makhani", "shahi paneer", "kadai paneer", "paneer curry"], per100: [230, 8, 9, 18, 1.5], units: BOWL, reviewed: false },
  { id: "chicken-curry", name: "Chicken curry", aliases: ["chicken gravy", "chicken masala", "home chicken curry"], per100: [150, 14, 4, 9, 1], units: BOWL, reviewed: false },
  { id: "butter-chicken", name: "Butter chicken", aliases: ["murgh makhani", "chicken makhani"], per100: [200, 14, 6, 13, 1], units: BOWL, reviewed: false },
  { id: "mutton-curry", name: "Mutton curry", aliases: ["mutton gravy", "goat curry", "mutton masala"], per100: [190, 15, 3, 13, 0.8], units: BOWL, reviewed: false },
  { id: "fish-curry", name: "Fish curry", aliases: ["machli curry", "fish gravy"], per100: [130, 14, 4, 6, 0.8], units: BOWL, reviewed: false },
  { id: "egg-curry", name: "Egg curry", aliases: ["anda curry"], per100: [150, 9, 5, 10.5, 1], units: BOWL, reviewed: false },
  { id: "aloo-sabzi", name: "Aloo sabzi", aliases: ["aloo gobi", "potato sabzi", "aloo bhaji", "aloo curry", "jeera aloo"], per100: [100, 2.2, 12, 5, 2.5], units: BOWL, reviewed: false },
  { id: "bhindi", name: "Bhindi sabzi", aliases: ["bhindi", "okra", "bhindi fry", "bhindi masala"], per100: [90, 2, 8, 6, 3], units: BOWL, reviewed: false },
  { id: "mixed-veg", name: "Mixed veg sabzi", aliases: ["sabzi", "sabji", "mix veg", "vegetable curry", "veg curry"], per100: [85, 2.5, 9, 4.5, 3], units: BOWL, reviewed: false },

  // South Indian and snacks
  { id: "idli", name: "Idli", aliases: ["idly", "idlis"], per100: [140, 4.5, 29, 0.5, 1.5], units: { piece: 40, g: 1 }, reviewed: false },
  { id: "dosa", name: "Plain dosa", aliases: ["dosa", "plain dosa", "dosai"], per100: [160, 4, 27, 4, 1], units: { piece: 80, g: 1 }, reviewed: false },
  { id: "masala-dosa", name: "Masala dosa", aliases: ["masala dosai"], per100: [160, 3.5, 25, 5.5, 2], units: { piece: 180, plate: 180, g: 1 }, reviewed: false },
  { id: "medu-vada", name: "Medu vada", aliases: ["vada", "uzhunnu vada", "vadai"], per100: [280, 8, 27, 15, 3], units: { piece: 50, g: 1 }, reviewed: false },
  { id: "upma", name: "Upma", aliases: ["rava upma", "uppittu"], per100: [140, 3.5, 21, 4.5, 1.5], units: { plate: 200, bowl: 180, katori: 150, g: 1 }, reviewed: false },
  { id: "poha", name: "Poha", aliases: ["kanda poha", "aval", "pohe"], per100: [130, 2.5, 23, 3, 1.2], units: { plate: 180, bowl: 180, katori: 150, g: 1 }, reviewed: false },
  { id: "dhokla", name: "Dhokla", aliases: ["khaman", "khaman dhokla"], per100: [160, 6, 25, 4, 1.5], units: { piece: 30, plate: 150, g: 1 }, reviewed: false },
  { id: "samosa", name: "Samosa", aliases: ["samosas"], per100: [260, 4.5, 28, 15, 2.5], units: { piece: 100, g: 1 }, reviewed: false },
  { id: "vada-pav", name: "Vada pav", aliases: ["wada pav", "vadapav"], per100: [200, 5, 28, 10, 2], units: { piece: 150, g: 1 }, reviewed: false },
  { id: "pav-bhaji", name: "Pav bhaji", aliases: ["pav bhaaji"], per100: [150, 3.5, 20, 6.5, 3], units: { plate: 300, g: 1 }, reviewed: false },
  { id: "maggi", name: "Instant noodles", aliases: ["maggi", "maggie", "noodles", "instant noodles"], per100: [430, 9, 60, 17, 2], units: { packet: 70, g: 1 }, reviewed: false },
  { id: "sprouts", name: "Sprouts salad", aliases: ["sprouts", "moong sprouts", "sprouted moong"], per100: [45, 3.5, 7, 0.5, 2], units: { katori: 100, bowl: 150, plate: 150, g: 1 }, reviewed: false },
  { id: "salad", name: "Green salad", aliases: ["salad", "cucumber salad", "kachumber", "cucumber", "kheera"], per100: [20, 0.9, 4, 0.2, 1.2], units: { plate: 150, bowl: 150, katori: 100, g: 1 }, reviewed: false },
  { id: "gulab-jamun", name: "Gulab jamun", aliases: ["gulab jamuns", "jamun"], per100: [330, 4, 50, 13, 0.5], units: { piece: 40, g: 1 }, reviewed: false },

  // Eggs, meat, dairy
  { id: "egg-boiled", name: "Boiled egg", aliases: ["egg", "eggs", "anda", "boiled egg", "boiled eggs", "ande"], per100: [155, 13, 1.1, 11, 0], units: { piece: 50, g: 1 }, reviewed: false },
  { id: "omelette", name: "Omelette", aliases: ["omelet", "omlette", "masala omelette"], per100: [155, 11, 1.5, 12, 0.3], units: { piece: 120, g: 1 }, reviewed: false },
  { id: "egg-bhurji", name: "Egg bhurji", aliases: ["anda bhurji", "scrambled eggs", "scrambled egg"], per100: [180, 11, 3, 14, 0.5], units: { katori: 120, plate: 150, g: 1 }, reviewed: false },
  { id: "chicken-breast", name: "Chicken breast (cooked)", aliases: ["chicken breast", "grilled chicken", "boiled chicken", "chicken"], per100: [165, 31, 0, 3.6, 0], units: { g: 1, piece: 120 }, reviewed: false },
  { id: "tandoori-chicken", name: "Tandoori chicken", aliases: ["tandoori", "chicken tandoori"], per100: [150, 25, 3, 5, 0.5], units: { piece: 120, plate: 250, g: 1 }, reviewed: false },
  { id: "chicken-tikka", name: "Chicken tikka", aliases: ["tikka"], per100: [150, 22, 3, 6, 0.5], units: { piece: 30, plate: 200, g: 1 }, reviewed: false },
  { id: "paneer", name: "Paneer", aliases: ["cottage cheese", "raw paneer"], per100: [265, 18, 3.5, 20, 0], units: { g: 1, piece: 25 }, reviewed: false },
  { id: "soya-chunks", name: "Soya chunks (dry)", aliases: ["soya chunks", "soya", "soy chunks", "nutrela"], per100: [345, 52, 33, 0.5, 13], units: { g: 1, katori: 50 }, reviewed: false },
  { id: "curd", name: "Curd", aliases: ["dahi", "yogurt", "yoghurt", "plain curd"], per100: [60, 3.5, 4.5, 3, 0], units: { katori: 150, bowl: 200, cup: 200, g: 1 }, reviewed: false },
  { id: "raita", name: "Raita", aliases: ["cucumber raita", "boondi raita"], per100: [55, 2.5, 5, 2.5, 0.5], units: BOWL, reviewed: false },

  // Drinks
  { id: "chaas", name: "Buttermilk", aliases: ["chaas", "chhaas", "chaach", "buttermilk", "mattha", "majjige", "moru"], per100: [25, 1.5, 2.5, 0.8, 0], units: DRINK, reviewed: false },
  { id: "milk", name: "Milk (toned)", aliases: ["milk", "doodh", "toned milk"], per100: [60, 3.2, 4.8, 3, 0], units: DRINK, reviewed: false },
  { id: "chai", name: "Chai with milk and sugar", aliases: ["chai", "tea", "masala chai", "cutting chai", "milk tea", "adrak chai"], per100: [50, 1.6, 7.5, 1.5, 0], units: { cup: 150, glass: 200, ml: 1 }, reviewed: false },
  { id: "coffee", name: "Coffee with milk and sugar", aliases: ["coffee", "filter coffee", "milk coffee", "cold coffee"], per100: [45, 1.6, 6.5, 1.5, 0], units: { cup: 150, glass: 250, ml: 1 }, reviewed: false },
  { id: "black-coffee", name: "Black coffee", aliases: ["black coffee", "americano", "espresso"], per100: [2, 0.1, 0, 0, 0], units: { cup: 200, ml: 1 }, reviewed: false },
  { id: "lassi", name: "Sweet lassi", aliases: ["lassi", "sweet lassi"], per100: [100, 3, 15, 3, 0], units: DRINK, reviewed: false },
  { id: "coconut-water", name: "Coconut water", aliases: ["nariyal pani", "tender coconut"], per100: [19, 0.7, 3.7, 0.2, 1.1], units: { glass: 250, piece: 250, ml: 1 }, reviewed: false },

  // Gym staples, fruit, nuts, extras
  { id: "whey", name: "Whey protein", aliases: ["whey", "protein shake", "protein powder", "whey shake", "whey protein"], per100: [400, 80, 8, 5, 0], units: { scoop: 30, g: 1 }, reviewed: false },
  { id: "oats-milk", name: "Oats with milk", aliases: ["oats", "oatmeal", "porridge", "oats porridge"], per100: [100, 4.5, 14, 3, 1.5], units: { bowl: 250, katori: 150, g: 1 }, reviewed: false },
  { id: "peanut-butter", name: "Peanut butter", aliases: ["pb", "peanut butter"], per100: [590, 25, 20, 50, 6], units: { tbsp: 16, tsp: 5, g: 1 }, reviewed: false },
  { id: "almonds", name: "Almonds", aliases: ["badam", "almond"], per100: [579, 21, 22, 50, 12.5], units: { piece: 1.2, g: 1, katori: 30 }, reviewed: false },
  { id: "banana", name: "Banana", aliases: ["kela", "bananas"], per100: [89, 1.1, 23, 0.3, 2.6], units: { piece: 120, g: 1 }, reviewed: false },
  { id: "apple", name: "Apple", aliases: ["seb", "apples"], per100: [52, 0.3, 14, 0.2, 2.4], units: { piece: 180, g: 1 }, reviewed: false },
  { id: "mango", name: "Mango", aliases: ["aam", "mangoes"], per100: [60, 0.8, 15, 0.4, 1.6], units: { piece: 200, katori: 150, g: 1 }, reviewed: false },
  { id: "ghee", name: "Ghee", aliases: ["desi ghee"], per100: [900, 0, 0, 100, 0], units: { tsp: 5, tbsp: 14, g: 1 }, reviewed: false },
  { id: "sugar", name: "Sugar", aliases: ["cheeni", "shakkar"], per100: [400, 0, 100, 0, 0], units: { tsp: 4, tbsp: 12, g: 1 }, reviewed: false },
  { id: "pizza", name: "Pizza", aliases: ["pizza slice"], per100: [270, 11, 33, 10, 2], units: { slice: 100, piece: 100, g: 1 }, reviewed: false },
  { id: "veg-burger", name: "Veg burger", aliases: ["burger", "aloo tikki burger"], per100: [240, 7, 32, 9, 2.5], units: { piece: 150, g: 1 }, reviewed: false },
];

/** Grams of a unit when a dish doesn't list it (drinks treat ml as grams). Piece, slice and packet have no default. */
export const DEFAULT_UNIT_GRAMS: Partial<Record<FoodUnit, number>> = {
  katori: 150,
  bowl: 200,
  plate: 250,
  glass: 250,
  cup: 200,
  tbsp: 15,
  tsp: 5,
  scoop: 30,
  g: 1,
  ml: 1,
};

const byId = new Map(DISHES.map((d) => [d.id, d]));
export const dishById = (id: string): Dish | undefined => byId.get(id);
