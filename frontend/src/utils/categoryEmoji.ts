// Picture shown for a product that has no photos yet: first by product name
// (fruits and vegetables get their own), then by category.
// The mobile app can use the same list.
const CATEGORY_EMOJI: Record<string, string> = {
  'Automotive & Travel':           '🚗',
  'Baby Products':                 '🍼',
  'Bakery Products':               '🍞',
  'Beauty & Cosmetics':            '💄',
  'Breakfast Products':            '🥣',
  'Chocolates, Candies & Sweets':  '🍫',
  'Clothing & Accessories':        '👕',
  'Cold Drinks & Beverages':       '🥤',
  'Cooking & Baking Ingredients':  '🧁',
  'Cooking Oils & Fats':           '🫒',
  'Dairy & Eggs':                  '🥛',
  'Dry Fruits & Seeds':            '🥜',
  'Electronics & Accessories':     '🔌',
  'Feminine Hygiene':              '🌸',
  'Food Storage':                  '🫙',
  'Fresh Fruits':                  '🍎',
  'Fresh Vegetables':              '🥦',
  'Frozen Foods':                  '🧊',
  'Gardening & Outdoor':           '🌱',
  'Health & First Aid':            '🩹',
  'Home & Utility':                '🏠',
  'Home Decor':                    '🖼️',
  'Home Fragrance & Air Care':     '🕯️',
  'Household Cleaning':            '🧽',
  'International Foods':           '🍜',
  'Kitchen Essentials':            '🍳',
  'Meat, Fish & Seafood':          '🐟',
  'Paper & Disposable Items':      '🧻',
  'Personal Care & Hygiene':       '🧴',
  'Pet Products':                  '🐾',
  'Pulses, Dal & Beans':           '🫘',
  'Ready-to-Cook & Instant Foods': '🍲',
  'Rice, Grains & Cereals':        '🌾',
  'Sauces, Condiments & Pickles':  '🥫',
  'Seasonal & Festival':           '🪔',
  'Snacks & Namkeen':              '🍿',
  'Spices, Masala & Seasonings':   '🌶️',
  'Sports & Fitness':              '🏸',
  'Stationery & Office Supplies':  '✏️',
  'Tea, Coffee & Hot Beverages':   '☕',
  'Toys & Entertainment':          '🧸',
};

// Checked in order; the first word found in the product name wins
const NAME_EMOJI: [RegExp, string][] = [
  [/\bbanana/i, '🍌'], [/\bmango/i, '🥭'], [/\bapple/i, '🍎'], [/\borange|mosambi|sweet lime/i, '🍊'],
  [/\bgrape/i, '🍇'], [/\bwatermelon/i, '🍉'], [/\bmelon/i, '🍈'], [/\bpineapple/i, '🍍'],
  [/\bstrawberr/i, '🍓'], [/\bcherr/i, '🍒'], [/\bpeach/i, '🍑'], [/\bpear\b/i, '🍐'], [/\blemon|lime\b/i, '🍋'],
  [/\bkiwi/i, '🥝'], [/\bcoconut/i, '🥥'], [/\bavocado/i, '🥑'],
  [/\btomato/i, '🍅'], [/\bpotato/i, '🥔'], [/\bonion/i, '🧅'], [/\bgarlic/i, '🧄'], [/\bcarrot/i, '🥕'],
  [/\bbrinjal|eggplant|aubergine/i, '🍆'], [/\bcorn\b/i, '🌽'], [/\bcucumber/i, '🥒'], [/\bchil+i/i, '🌶️'],
  [/\bcapsicum|bell pepper/i, '🫑'], [/\bmushroom/i, '🍄'], [/\bcabbage|lettuce|spinach|palak|greens/i, '🥬'],
  [/\bbroccoli|cauliflower/i, '🥦'], [/\bginger/i, '🫚'],
  [/\begg/i, '🥚'], [/\bcheese|paneer/i, '🧀'], [/\bbutter\b/i, '🧈'], [/\bmilk/i, '🥛'],
  [/\bchicken/i, '🍗'], [/\bmutton|meat\b/i, '🥩'], [/\bprawn|shrimp/i, '🦐'], [/\bcrab/i, '🦀'], [/\bfish/i, '🐟'],
  [/\bbread|bun\b|pav\b/i, '🍞'], [/\bcake/i, '🍰'], [/\bcookie|biscuit/i, '🍪'], [/\bcroissant/i, '🥐'],
  [/\bhoney/i, '🍯'], [/\bsalt\b/i, '🧂'], [/\bnoodle/i, '🍜'], [/\bpasta/i, '🍝'], [/\bpizza/i, '🍕'],
  [/\bice cream/i, '🍨'], [/\bjuice/i, '🧃'], [/\btea\b/i, '🍵'], [/\bcoffee/i, '☕'],
];

export function categoryEmoji(category?: string | null, productName?: string | null): string {
  if (productName) {
    for (const [re, emoji] of NAME_EMOJI) if (re.test(productName)) return emoji;
  }
  return (category && CATEGORY_EMOJI[category]) || '🛒';
}
