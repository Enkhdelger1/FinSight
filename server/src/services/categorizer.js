/**
 * Expense categoriser — a multinomial Naive Bayes text classifier.
 *
 * It is trained on two sources:
 *   1. A built-in seed corpus of merchant / product words per category (English + Mongolian).
 *   2. The user's own labelled history (merchant + description + item names -> category),
 *      weighted higher, so the model adapts to each user as they correct its suggestions.
 *
 * P(c | words) ∝ P(c) · Π P(w | c), computed in log space with Laplace smoothing.
 */

export const SEED_CORPUS = {
  groceries: `supermarket grocery groceries market mart nomin emart e-mart cu gs25 circle k sansar minii delguur
    milk bread eggs cheese butter yogurt rice flour sugar meat beef chicken pork mutton fish vegetables fruit
    apple banana tomato potato onion carrot water juice cereal pasta oil salt tea coffee beans snacks
    walmart tesco aldi lidl carrefour costco kroger safeway whole foods trader joes
    номин емарт имарт сансар сүү талх өндөг мах гурил будаа элсэн чихэр хүнс дэлгүүр супермаркет ногоо жимс төмс сонгино лууван ус цай тос`,
  dining: `restaurant cafe café coffee shop starbucks bakery pizza burger kfc mcdonalds subway dominos
    bistro grill bar pub diner sushi noodle ramen kitchen tavern brunch lunch dinner breakfast
    latte cappuccino americano espresso tip service gratuity takeaway delivery foodpanda
    ресторан кафе хоолны газар цайны газар бууз хуушуур цуйван пицца кофе үйлчилгээ`,
  transport: `taxi uber lyft bolt ubcab bus metro subway train tram ticket fare parking toll
    fuel gas petrol diesel shell bp chevron exxon station petrovis magnai sod mongol car wash
    tire repair mechanic garage oil change transit card
    такси автобус түлш бензин шатахуун зогсоол тасалбар машин засвар`,
  shopping: `clothing clothes apparel shoes shirt jeans dress jacket zara h&m uniqlo nike adidas
    electronics phone laptop headphones cable charger amazon ebay aliexpress ikea furniture
    cosmetics makeup perfume store mall department gift toys hardware home decor
    хувцас гутал цамц өмд дэлгүүр утас компьютер бэлэг тоглоом гоо сайхан`,
  utilities: `electricity electric water bill utility utilities internet wifi broadband mobile plan
    phone bill unitel mobicom skytel gmobile univision ddish heating gas bill sewage trash
    subscription netflix spotify icloud google storage invoice monthly
    цахилгаан ус дулаан интернэт төлбөр нэхэмжлэх утасны төлбөр`,
  housing: `rent lease landlord apartment mortgage housing property hoa maintenance deposit
    plumber electrician cleaning repair furniture rental insurance home
    түрээс байр орон сууц ипотек засвар`,
  health: `pharmacy drugstore medicine medical hospital clinic doctor dentist dental vitamins
    prescription cvs walgreens boots optician glasses lab test therapy insurance gym fitness
    эмийн сан эм эмнэлэг шүд эмч витамин фитнесс`,
  entertainment: `cinema movie movies theater theatre concert tickets ticketmaster game games steam
    playstation xbox nintendo museum park bowling karaoke club festival netflix spotify
    disney hulu youtube premium book books hobby sports event
    кино театр концерт тоглолт тоглоом караоке клуб`,
  education: `school university college tuition course courses udemy coursera books textbook
    stationery notebook pen pencil exam fee training seminar workshop library language class
    сургууль их сургууль төлбөр сурах бичиг дэвтэр үзэг сургалт хичээл`,
  travel: `hotel hostel airbnb booking expedia flight airline airlines airport baggage
    miat aeroflot korean air visa passport tour travel trip resort luggage car rental
    зочид буудал нислэг онгоц аялал виз`,
  other: `misc miscellaneous other fee charge service donation charity gift card atm withdrawal
    бусад хандив`,
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'of', 'a', 'an', 'to', 'in', 'on', 'at', 'with', 'by', 'from', 'no', 'qty',
  'total', 'subtotal', 'tax', 'vat', 'cash', 'card', 'change', 'receipt', 'thank', 'you', 'item', 'items',
  'нийт', 'дүн', 'бэлэн', 'карт', 'баярлалаа', 'ширхэг', 'нөат',
]);

export function tokenize(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}&]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOP_WORDS.has(t));
}

export class NaiveBayesClassifier {
  constructor({ alpha = 1 } = {}) {
    this.alpha = alpha;
    this.docCounts = new Map();   // label -> number of training docs
    this.wordCounts = new Map();  // label -> Map(word -> count)
    this.totalWords = new Map();  // label -> total word count
    this.vocab = new Set();
    this.totalDocs = 0;
  }

  learn(text, label, weight = 1) {
    const tokens = Array.isArray(text) ? text : tokenize(text);
    if (!tokens.length) return;
    this.totalDocs += weight;
    this.docCounts.set(label, (this.docCounts.get(label) || 0) + weight);
    if (!this.wordCounts.has(label)) this.wordCounts.set(label, new Map());
    const wc = this.wordCounts.get(label);
    for (const t of tokens) {
      this.vocab.add(t);
      wc.set(t, (wc.get(t) || 0) + weight);
      this.totalWords.set(label, (this.totalWords.get(label) || 0) + weight);
    }
  }

  /** @returns {{label: string, confidence: number, scores: Record<string, number>} | null} */
  predict(text) {
    const tokens = Array.isArray(text) ? text : tokenize(text);
    const known = tokens.filter((t) => this.vocab.has(t));
    if (!known.length || !this.totalDocs) return null;
    const V = this.vocab.size;
    const logScores = {};
    for (const [label, docs] of this.docCounts) {
      const wc = this.wordCounts.get(label);
      const tw = this.totalWords.get(label) || 0;
      let s = Math.log(docs / this.totalDocs);
      for (const t of known) s += Math.log(((wc.get(t) || 0) + this.alpha) / (tw + this.alpha * V));
      logScores[label] = s;
    }
    // softmax to turn log-likelihoods into probabilities
    const max = Math.max(...Object.values(logScores));
    let sum = 0;
    const probs = {};
    for (const [l, s] of Object.entries(logScores)) { probs[l] = Math.exp(s - max); sum += probs[l]; }
    let best = null;
    for (const l of Object.keys(probs)) {
      probs[l] /= sum;
      if (!best || probs[l] > probs[best]) best = l;
    }
    return { label: best, confidence: probs[best], scores: probs };
  }
}

/** Seed model: each seed word is one tiny document, so every category gets a fair prior. */
export function buildSeedModel() {
  const model = new NaiveBayesClassifier();
  for (const [label, words] of Object.entries(SEED_CORPUS)) {
    for (const w of tokenize(words)) model.learn([w], label);
  }
  return model;
}

/**
 * Build a model personalised with the user's history.
 * @param {Array<{text: string, label: string}>} history labelled past expenses
 */
export function buildUserModel(history = []) {
  const model = buildSeedModel();
  for (const h of history) model.learn(h.text, h.label, 3); // user data outweighs the seed corpus
  return model;
}

/**
 * Suggest a category for a parsed receipt / free text.
 * @returns {{label: string, confidence: number} } falls back to 'other' when nothing matches
 */
export function suggestCategory(model, { merchant = '', description = '', items = [] } = {}) {
  // merchant words are most informative, so repeat them
  const text = [merchant, merchant, description, ...items.map((i) => i.name || i)].join(' ');
  const result = model.predict(text);
  if (!result || result.confidence < 0.2) return { label: 'other', confidence: result?.confidence ?? 0 };
  return { label: result.label, confidence: Number(result.confidence.toFixed(3)) };
}
