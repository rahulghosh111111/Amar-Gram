// src/utils/careTips.ts
// Care tips by category (same text as the mobile app). Used on product
// pages and, after delivery, on the order tracking page.

export interface CareTip { icon: string; title: string; detail: string }

export const CARE_TIPS: Record<string, CareTip[]> = {
  default: [
    { icon: "💧", title: "Watering", detail: "Water when the top 2–3 cm of soil feels dry, and water deeply so it reaches the roots. Empty any water left standing in the saucer." },
    { icon: "☀️", title: "Light", detail: "Most plants grow best with plenty of bright light. Check the label to see whether your plant prefers full sun or partial shade." },
    { icon: "🪴", title: "Soil", detail: "Use a fresh, well-draining potting mix with some compost or vermicompost mixed in." },
    { icon: "🌱", title: "Feeding", detail: "Feed once a month in the growing season with vermicompost or a balanced fertiliser." },
    { icon: "🐛", title: "Pests", detail: "Look under the leaves every week. Spray neem oil (5 ml per litre of water) at the first sign of insects." },
  ],
  "Flowering & Ornamental Plants": [
    { icon: "💧", title: "Watering", detail: "Water when the top 2–3 cm of soil is dry: usually every 1–2 days in summer and every 3–4 days in winter. Water at the base, not over the flowers." },
    { icon: "☀️", title: "Light", detail: "Most flowering plants need 5–6 hours of direct sun a day to bloom well. Roses and hibiscus flower best in full morning sun." },
    { icon: "✂️", title: "Deadheading", detail: "Pinch off faded flowers regularly so the plant keeps making new buds instead of seeds." },
    { icon: "🌱", title: "Feeding", detail: "Feed every 2–3 weeks in the growing season with a bloom booster or diluted vermicompost tea." },
    { icon: "🐛", title: "Pests", detail: "Check under the leaves for aphids and mealybugs. Spray neem oil (5 ml per litre of water) every 10–15 days to keep them away." },
  ],
  "Fruit & Timber Saplings": [
    { icon: "⛏️", title: "Planting", detail: "Dig a pit about 60 × 60 × 60 cm, mix the soil with 10–15 kg of well-rotted manure, and plant at the same depth as in the nursery bag. Keep the graft joint above the soil." },
    { icon: "💧", title: "Watering", detail: "Water young saplings 2–3 times a week in the first year (daily in peak summer), then deeply once a week once established. Don't let water stand around the stem." },
    { icon: "☀️", title: "Light", detail: "Plant in full sun. Fruit trees need 6–8 hours of direct sunlight a day to flower and fruit well." },
    { icon: "✂️", title: "Pruning", detail: "Remove any shoots that sprout below the graft joint as soon as you see them. Shape the young tree with light pruning after the monsoon." },
    { icon: "🌱", title: "Feeding", detail: "Add manure or compost at the start of the monsoon and again after it. Grafted fruit trees usually start fruiting in 2–4 years." },
  ],
  "Indoor & Air-Purifying Plants": [
    { icon: "💧", title: "Watering", detail: "Water only when the top 3–5 cm of soil is dry: about once a week for most houseplants, every 2–3 weeks for succulents. Overwatering is the most common problem." },
    { icon: "☀️", title: "Light", detail: "Bright, indirect light near a window is ideal. Keep them out of harsh afternoon sun through glass, which can scorch the leaves." },
    { icon: "🌡️", title: "Temperature", detail: "Keep between 18–30°C, away from AC vents, heaters and cold draughts." },
    { icon: "🧽", title: "Cleaning", detail: "Wipe the dust off the leaves every couple of weeks so the plant can breathe and keep cleaning the air." },
    { icon: "🪴", title: "Repotting", detail: "Repot once a year in spring into a pot one size larger, with a drainage hole." },
  ],
  "Pots & Planters": [
    { icon: "💦", title: "Drainage", detail: "Make sure the pot has a drainage hole. A layer of pebbles or broken clay pieces at the bottom stops the hole from blocking." },
    { icon: "📏", title: "Picking a size", detail: "Choose a pot 3–5 cm wider than the plant's root ball. A pot that's too big holds extra water and can rot the roots." },
    { icon: "🏺", title: "Clay pots", detail: "Terracotta breathes and dries quickly, which suits succulents and herbs. Soak a new clay pot in water for an hour before planting." },
    { icon: "☀️", title: "Plastic pots", detail: "Keep plastic pots out of harsh all-day sun so they don't fade or turn brittle." },
    { icon: "🧼", title: "Cleaning", detail: "Wash pots with mild soapy water before reusing them, and use a saucer indoors (empty it 30 minutes after watering)." },
  ],
  "Gardening Supplies": [
    { icon: "🪴", title: "Potting mix", detail: "Use it as it comes for most plants. For succulents, mix one part sand or perlite with two parts potting mix." },
    { icon: "🌾", title: "Manure & vermicompost", detail: "Mix 1–2 handfuls into the top soil of a medium pot once a month in the growing season, then water well." },
    { icon: "🌱", title: "Fertiliser", detail: "Always follow the dose on the pack: too much fertiliser burns the roots. Apply it to moist soil, never to a dry plant." },
    { icon: "🧤", title: "Tools", detail: "Clean and dry your tools after use and oil the blades now and then to stop rust. Wear gloves when handling fertiliser." },
    { icon: "📦", title: "Storage", detail: "Keep bags sealed in a cool, dry place, away from children and pets." },
  ],
};

export const careTipsFor = (category?: string | null): CareTip[] =>
  (category && CARE_TIPS[category]) || CARE_TIPS.default;
