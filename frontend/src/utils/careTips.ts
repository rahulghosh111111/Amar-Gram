// src/utils/careTips.ts
// Storage and handling tips by kind of product. Used on product pages and,
// after delivery, on the order tracking page.

export interface CareTip { icon: string; title: string; detail: string }

/** Which group of tips each inventory category uses. Categories not listed use "pantry". */
const GROUP: Record<string, TipGroup> = {
  'Fresh Fruits':                  'fresh',
  'Fresh Vegetables':              'fresh',
  'Dairy & Eggs':                  'chilled',
  'Bakery Products':               'bakery',
  'Frozen Foods':                  'frozen',
  'Meat, Fish & Seafood':          'meat',
  'Baby Products':                 'care',
  'Beauty & Cosmetics':            'care',
  'Feminine Hygiene':              'care',
  'Health & First Aid':            'care',
  'Personal Care & Hygiene':       'care',
  'Household Cleaning':            'cleaning',
  'Home Fragrance & Air Care':     'cleaning',
  'Automotive & Travel':           'goods',
  'Clothing & Accessories':        'goods',
  'Electronics & Accessories':     'goods',
  'Food Storage':                  'goods',
  'Gardening & Outdoor':           'goods',
  'Home & Utility':                'goods',
  'Home Decor':                    'goods',
  'Kitchen Essentials':            'goods',
  'Paper & Disposable Items':      'goods',
  'Seasonal & Festival':           'goods',
  'Sports & Fitness':              'goods',
  'Stationery & Office Supplies':  'goods',
  'Toys & Entertainment':          'goods',
  'Pet Products':                  'pantry',
};

type TipGroup = 'pantry' | 'fresh' | 'chilled' | 'bakery' | 'frozen' | 'meat' | 'care' | 'cleaning' | 'goods';

export const TIP_GROUP_LABEL: Record<TipGroup, string> = {
  pantry: 'Dry groceries', fresh: 'Fruits & vegetables', chilled: 'Dairy & eggs', bakery: 'Bakery',
  frozen: 'Frozen food', meat: 'Meat & fish', care: 'Personal care', cleaning: 'Cleaning products', goods: 'Home & general goods',
};

export const CARE_TIPS: Record<TipGroup, CareTip[]> = {
  pantry: [
    { icon: '🫙', title: 'Store airtight', detail: 'After opening, move rice, dal, flour, spices and snacks into clean, dry, airtight containers to keep out moisture and insects.' },
    { icon: '🌡️', title: 'Cool and dry', detail: 'Keep them in a cool, dry cupboard away from the stove and direct sunlight.' },
    { icon: '📅', title: 'Check the date', detail: 'Use the oldest pack first and finish it before the expiry date printed on the pack.' },
  ],
  fresh: [
    { icon: '🧺', title: 'Unpack quickly', detail: 'Take fruits and vegetables out of the bag when they arrive so they can breathe. Remove any bruised pieces.' },
    { icon: '❄️', title: 'Fridge or basket', detail: 'Leafy greens, beans and cut fruit go in the fridge. Potatoes, onions, garlic and bananas keep best in a cool, airy basket.' },
    { icon: '💧', title: 'Wash before use', detail: 'Wash just before cooking or eating, not before storing: moisture makes them spoil faster.' },
  ],
  chilled: [
    { icon: '❄️', title: 'Refrigerate', detail: 'Put milk, curd, paneer, butter and cheese in the fridge as soon as they arrive (below 5 °C).' },
    { icon: '🥚', title: 'Eggs', detail: 'Keep eggs in their tray inside the fridge, not in the door, and wash them only just before use.' },
    { icon: '📅', title: 'Use by the date', detail: 'Use opened packs within 2–3 days and always before the date printed on the pack.' },
  ],
  bakery: [
    { icon: '🍞', title: 'Keep it closed', detail: 'Keep bread and buns in their bag, tightly closed, at room temperature.' },
    { icon: '📅', title: 'Eat fresh', detail: 'Bakery items are best within 2–3 days. Freeze bread you will not finish in time.' },
    { icon: '👀', title: 'Check before eating', detail: 'Throw away anything that smells sour or shows spots of mould.' },
  ],
  frozen: [
    { icon: '🧊', title: 'Freeze straight away', detail: 'Put frozen food in the freezer (−18 °C) as soon as it arrives.' },
    { icon: '🔁', title: 'Do not refreeze', detail: 'Thaw only what you need, in the fridge, and never refreeze food that has fully thawed.' },
    { icon: '🍳', title: 'Cook thoroughly', detail: 'Follow the cooking directions on the pack and make sure it is piping hot all the way through.' },
  ],
  meat: [
    { icon: '❄️', title: 'Chill at once', detail: 'Refrigerate fish and meat as soon as they arrive and cook within 1–2 days, or freeze them.' },
    { icon: '🔪', title: 'Keep separate', detail: 'Keep raw meat and fish away from cooked and ready-to-eat food, and use a separate chopping board.' },
    { icon: '🔥', title: 'Cook well', detail: 'Cook until the meat is no longer pink and the juices run clear. Wash hands and boards after handling.' },
  ],
  care: [
    { icon: '🌡️', title: 'Store properly', detail: 'Keep in a cool, dry place out of direct sunlight, with the cap closed.' },
    { icon: '👶', title: 'Out of reach', detail: 'Keep medicines and personal care products away from children.' },
    { icon: '📖', title: 'Read the label', detail: 'Follow the directions on the pack and do a small patch test before using a new skin product.' },
  ],
  cleaning: [
    { icon: '🧤', title: 'Handle safely', detail: 'Wear gloves for strong cleaners and never mix different cleaning products together.' },
    { icon: '👶', title: 'Out of reach', detail: 'Store cleaners in their original bottles, closed, away from food, children and pets.' },
    { icon: '🪟', title: 'Ventilate', detail: 'Open a window while using sprays, phenyl or toilet cleaners.' },
  ],
  goods: [
    { icon: '📦', title: 'Check on delivery', detail: 'Open the package when it arrives and check the item. Contact us on WhatsApp if something is wrong.' },
    { icon: '📖', title: 'Read the instructions', detail: 'Follow the instructions and safety notes that come with the product.' },
    { icon: '🧽', title: 'Keep it clean', detail: 'Wipe with a soft, dry cloth and store in a dry place to make it last.' },
  ],
};

export const tipGroupFor = (category?: string | null): TipGroup =>
  (category && GROUP[category]) || 'pantry';

export const careTipsFor = (category?: string | null): CareTip[] =>
  CARE_TIPS[tipGroupFor(category)];
