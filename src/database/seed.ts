/**
 * Smart Pharmacy — Development Seed Script
 * =========================================
 * Populates a fresh database with:
 *   1. Medicine categories  (required before medicines)
 *   2. Sample medicines     (common Nigerian pharmacy stock)
 *   3. Admin user           (admin@smartpharmacy.local / Admin1234!)
 *   4. Demo pharmacy staff  (staff@smartpharmacy.local / Staff1234!)
 *   5. Demo patient         (patient@smartpharmacy.local / Patient1234!)
 *   6. Demo pharmacy        (with inventory seeded from the medicines above)
 *
 * Run:  npx ts-node src/database/seed.ts
 *
 * Safe to run multiple times — uses upsert / skip-if-exists checks.
 */

import 'dotenv/config';
import { supabase } from '../config/supabase';
import { logger } from '../config/logger';

// ─── 1. Medicine Categories ───────────────────────────────────────────────────

const CATEGORIES = [
  { name: 'Antibiotics',            slug: 'antibiotics',          description: 'Medicines that kill or inhibit bacterial growth.',        sort_order: 1 },
  { name: 'Analgesics',             slug: 'analgesics',           description: 'Pain relief and fever-reducing medicines.',               sort_order: 2 },
  { name: 'Antimalaria',            slug: 'antimalaria',          description: 'Medicines for prevention and treatment of malaria.',      sort_order: 3 },
  { name: 'Vitamins & Supplements', slug: 'vitamins-supplements', description: 'Nutritional support and immune boosters.',                sort_order: 4 },
  { name: 'Cardiovascular',         slug: 'cardiovascular',       description: 'Heart and blood pressure medications.',                   sort_order: 5 },
  { name: 'Diabetes',               slug: 'diabetes',             description: 'Blood sugar management medications.',                     sort_order: 6 },
  { name: 'Gastrointestinal',       slug: 'gastrointestinal',     description: 'Digestive system medicines (antacids, laxatives, etc.)', sort_order: 7 },
  { name: 'Respiratory',            slug: 'respiratory',          description: 'Asthma, cough, and breathing medicines.',                 sort_order: 8 },
  { name: 'Dermatology',            slug: 'dermatology',          description: 'Skin creams, antifungals, and topical treatments.',       sort_order: 9 },
  { name: 'Eye & Ear',              slug: 'eye-ear',              description: 'Ophthalmic and otic drops and solutions.',                sort_order: 10 },
  { name: 'Antiparasitic',          slug: 'antiparasitic',        description: 'Medicines for worms, lice, and other parasites.',        sort_order: 11 },
  { name: 'Hormones & Endocrine',   slug: 'hormones-endocrine',   description: 'Thyroid, contraceptives, and hormone therapies.',        sort_order: 12 },
];

// ─── 2. Medicines ─────────────────────────────────────────────────────────────

const MEDICINES = [
  // Antibiotics
  {
    name: 'Amoxicillin 500mg Capsule',
    generic_name: 'Amoxicillin trihydrate',
    brand_names: ['Amoxil', 'Trimox', 'Wymox'],
    category_slug: 'antibiotics',
    description: 'Broad-spectrum penicillin antibiotic for bacterial infections including respiratory tract, ear, and urinary tract infections.',
    usage_info: 'Adults: 250–500 mg every 8 hours or 500–875 mg every 12 hours depending on infection severity. Take with or without food. Complete the full prescribed course.',
    side_effects: 'Diarrhoea, nausea, skin rash, vomiting. Severe: anaphylaxis (rare). Avoid if allergic to penicillin.',
    dosage_form: 'capsule',
    strength: '500mg',
    requires_rx: true,
    nafdac_number: 'A4-0026',
    manufacturer: 'GSK Nigeria Ltd',
  },
  {
    name: 'Ciprofloxacin 500mg Tablet',
    generic_name: 'Ciprofloxacin hydrochloride',
    brand_names: ['Cipro', 'Ciflox', 'Quintor'],
    category_slug: 'antibiotics',
    description: 'Fluoroquinolone antibiotic for urinary tract infections, respiratory infections, skin infections, and typhoid.',
    usage_info: 'Adults: 500 mg twice daily for 7–14 days depending on infection type. Take on empty stomach if possible. Drink plenty of water.',
    side_effects: 'Nausea, diarrhoea, dizziness, headache, photosensitivity. Avoid in children and pregnant women.',
    dosage_form: 'tablet',
    strength: '500mg',
    requires_rx: true,
    nafdac_number: 'A4-0187',
    manufacturer: 'Emzor Pharmaceuticals',
  },
  {
    name: 'Metronidazole 400mg Tablet',
    generic_name: 'Metronidazole',
    brand_names: ['Flagyl', 'Metrolyl', 'Zinacef'],
    category_slug: 'antibiotics',
    description: 'Antibiotic and antiprotozoal for anaerobic bacterial infections, amoebiasis, and giardia.',
    usage_info: 'Adults: 400 mg three times daily for 5–7 days. Take with food to reduce nausea. Avoid alcohol.',
    side_effects: 'Nausea, metallic taste, dizziness. Severe reactions with alcohol.',
    dosage_form: 'tablet',
    strength: '400mg',
    requires_rx: true,
    nafdac_number: 'A4-0044',
    manufacturer: 'May & Baker Nigeria',
  },

  // Analgesics
  {
    name: 'Paracetamol 500mg Tablet',
    generic_name: 'Acetaminophen',
    brand_names: ['Panadol', 'Emzor Paracetamol', 'Hedex', 'Tylenol'],
    category_slug: 'analgesics',
    description: 'The most widely used pain reliever and fever reducer. Safe for adults and children at recommended doses.',
    usage_info: 'Adults: 500–1000 mg every 4–6 hours as needed. Maximum 4 g (4000 mg) per day. Children: dose by weight.',
    side_effects: 'Rarely causes side effects at recommended doses. Overdose can cause serious liver damage. Avoid alcohol.',
    dosage_form: 'tablet',
    strength: '500mg',
    requires_rx: false,
    nafdac_number: 'A4-1234',
    manufacturer: 'Emzor Pharmaceuticals',
  },
  {
    name: 'Ibuprofen 400mg Tablet',
    generic_name: 'Ibuprofen',
    brand_names: ['Brufen', 'Advil', 'Nurofen', 'Calprofen'],
    category_slug: 'analgesics',
    description: 'NSAID for pain, fever, and inflammation including headache, toothache, period pain, and musculoskeletal conditions.',
    usage_info: 'Adults: 400 mg three to four times daily with food or milk. Do not exceed 1200 mg/day without medical supervision.',
    side_effects: 'Stomach upset, heartburn, nausea. Avoid in peptic ulcer, renal impairment, pregnancy (3rd trimester).',
    dosage_form: 'tablet',
    strength: '400mg',
    requires_rx: false,
    nafdac_number: 'A4-0891',
    manufacturer: 'GSK Consumer Nigeria',
  },
  {
    name: 'Diclofenac 50mg Tablet',
    generic_name: 'Diclofenac sodium',
    brand_names: ['Voltaren', 'Cataflam', 'Diclona'],
    category_slug: 'analgesics',
    description: 'NSAID for osteoarthritis, rheumatoid arthritis, musculoskeletal pain, and dysmenorrhoea.',
    usage_info: 'Adults: 50 mg 2–3 times daily with food. Modified-release forms taken once or twice daily.',
    side_effects: 'Gastrointestinal upset, oedema, increased blood pressure. Use lowest effective dose.',
    dosage_form: 'tablet',
    strength: '50mg',
    requires_rx: true,
    nafdac_number: 'A4-0562',
    manufacturer: 'Novartis Nigeria',
  },

  // Antimalaria
  {
    name: 'Artemether/Lumefantrine 20/120mg',
    generic_name: 'Artemether + Lumefantrine',
    brand_names: ['Coartem', 'Lonart', 'ALu'],
    category_slug: 'antimalaria',
    description: 'WHO-recommended first-line combination therapy for uncomplicated Plasmodium falciparum malaria.',
    usage_info: 'Weight-based dosing over 3 days (6 doses). Take with food (fatty food improves absorption). Complete full course even if feeling better.',
    side_effects: 'Headache, dizziness, anorexia, nausea, vomiting, abdominal pain. Generally well tolerated.',
    dosage_form: 'tablet',
    strength: '20/120mg',
    requires_rx: true,
    nafdac_number: 'A4-5678',
    manufacturer: 'Novartis Nigeria',
  },
  {
    name: 'Chloroquine 250mg Tablet',
    generic_name: 'Chloroquine phosphate',
    brand_names: ['Malarex', 'Plaquenil (hydroxychloroquine)'],
    category_slug: 'antimalaria',
    description: 'Used for malaria prophylaxis in sensitive areas and treatment of rheumatoid arthritis and lupus.',
    usage_info: 'Prophylaxis: 500 mg weekly. Treatment: loading dose 1 g then 500 mg at 6h, 24h, 48h.',
    side_effects: 'Nausea, visual disturbances (with long-term use), headache.',
    dosage_form: 'tablet',
    strength: '250mg',
    requires_rx: true,
    nafdac_number: 'A4-0015',
    manufacturer: 'May & Baker Nigeria',
  },

  // Vitamins & Supplements
  {
    name: 'Vitamin C 1000mg Effervescent Tablet',
    generic_name: 'Ascorbic acid',
    brand_names: ['Redoxon', 'Vitacee', 'Celin'],
    category_slug: 'vitamins-supplements',
    description: 'Essential water-soluble vitamin for immune support, collagen synthesis, and antioxidant protection.',
    usage_info: 'Dissolve 1 tablet in a glass of water daily. Best taken with or after food.',
    side_effects: 'High doses (>2 g/day) may cause kidney stones, diarrhoea, stomach upset.',
    dosage_form: 'tablet',
    strength: '1000mg',
    requires_rx: false,
    manufacturer: 'Bayer Nigeria',
  },
  {
    name: 'Folic Acid 5mg Tablet',
    generic_name: 'Folic acid (Vitamin B9)',
    brand_names: ['Folate', 'Folicin'],
    category_slug: 'vitamins-supplements',
    description: 'B vitamin essential for cell division. Prevents neural tube defects in pregnancy.',
    usage_info: 'Pregnancy prevention: 400 mcg daily. Treatment of deficiency: 5 mg daily. Take before and during first 12 weeks of pregnancy.',
    side_effects: 'Generally safe. Large doses may mask B12 deficiency symptoms.',
    dosage_form: 'tablet',
    strength: '5mg',
    requires_rx: false,
    nafdac_number: 'A4-2201',
    manufacturer: 'Pfizer Nigeria',
  },

  // Cardiovascular
  {
    name: 'Amlodipine 5mg Tablet',
    generic_name: 'Amlodipine besylate',
    brand_names: ['Norvasc', 'Amlopin', 'Amtas'],
    category_slug: 'cardiovascular',
    description: 'Calcium channel blocker for hypertension (high blood pressure) and stable angina.',
    usage_info: 'Adults: 5 mg once daily. May increase to 10 mg after 7–14 days if needed. Take at same time each day.',
    side_effects: 'Ankle/foot swelling, flushing, palpitations, headache, dizziness. Do not stop without medical advice.',
    dosage_form: 'tablet',
    strength: '5mg',
    requires_rx: true,
    nafdac_number: 'A4-3301',
    manufacturer: 'Pfizer Nigeria',
  },
  {
    name: 'Lisinopril 10mg Tablet',
    generic_name: 'Lisinopril',
    brand_names: ['Zestril', 'Prinivil', 'Lisivil'],
    category_slug: 'cardiovascular',
    description: 'ACE inhibitor for hypertension, heart failure, and post-myocardial infarction management.',
    usage_info: 'Initially 10 mg once daily. Maintenance 20–40 mg once daily. Monitor renal function and potassium.',
    side_effects: 'Persistent dry cough (common), dizziness, hyperkalemia. Contraindicated in pregnancy.',
    dosage_form: 'tablet',
    strength: '10mg',
    requires_rx: true,
    nafdac_number: 'A4-3456',
    manufacturer: 'AstraZeneca Nigeria',
  },
  {
    name: 'Atorvastatin 20mg Tablet',
    generic_name: 'Atorvastatin calcium',
    brand_names: ['Lipitor', 'Atorva', 'Storvas'],
    category_slug: 'cardiovascular',
    description: 'Statin for lowering LDL cholesterol and reducing cardiovascular risk.',
    usage_info: 'Adults: 10–80 mg once daily. Take at any time of day, with or without food. Avoid grapefruit juice.',
    side_effects: 'Muscle pain (myopathy), liver enzyme elevations. Report unexplained muscle pain immediately.',
    dosage_form: 'tablet',
    strength: '20mg',
    requires_rx: true,
    nafdac_number: 'A4-3789',
    manufacturer: 'Pfizer Nigeria',
  },

  // Diabetes
  {
    name: 'Metformin 500mg Tablet',
    generic_name: 'Metformin hydrochloride',
    brand_names: ['Glucophage', 'Diabex', 'Fortamet'],
    category_slug: 'diabetes',
    description: 'First-line biguanide oral antidiabetic for type 2 diabetes mellitus.',
    usage_info: 'Initially 500 mg twice daily with meals. Increase gradually to max 2500 mg/day. Monitor blood glucose.',
    side_effects: 'Nausea, diarrhoea, stomach upset (usually resolves). Rare: lactic acidosis. Contraindicated in renal failure.',
    dosage_form: 'tablet',
    strength: '500mg',
    requires_rx: true,
    nafdac_number: 'A4-4001',
    manufacturer: 'Merck Nigeria',
  },
  {
    name: 'Glibenclamide 5mg Tablet',
    generic_name: 'Glibenclamide (Glyburide)',
    brand_names: ['Daonil', 'Euglucon', 'Gliben'],
    category_slug: 'diabetes',
    description: 'Sulphonylurea stimulates insulin release for type 2 diabetes when metformin alone is inadequate.',
    usage_info: 'Initially 2.5–5 mg daily with breakfast. Adjust in steps of 2.5 mg. Max 15 mg/day.',
    side_effects: 'Hypoglycaemia, weight gain, nausea. Monitor blood glucose carefully, especially in elderly.',
    dosage_form: 'tablet',
    strength: '5mg',
    requires_rx: true,
    nafdac_number: 'A4-4102',
    manufacturer: 'Sanofi Nigeria',
  },

  // Gastrointestinal
  {
    name: 'Omeprazole 20mg Capsule',
    generic_name: 'Omeprazole',
    brand_names: ['Losec', 'Prilosec', 'Omizac', 'Zegerid'],
    category_slug: 'gastrointestinal',
    description: 'Proton pump inhibitor (PPI) for GERD, peptic ulcers, H. pylori eradication (with antibiotics), and Zollinger-Ellison syndrome.',
    usage_info: 'Adults: 20 mg once daily before breakfast for 4–8 weeks. Take 30–60 minutes before eating.',
    side_effects: 'Headache, nausea, diarrhoea, abdominal pain. Long-term use: B12 deficiency, hypomagnesaemia.',
    dosage_form: 'capsule',
    strength: '20mg',
    requires_rx: false,
    nafdac_number: 'A4-5001',
    manufacturer: 'AstraZeneca Nigeria',
  },
  {
    name: 'Oral Rehydration Salt Sachet',
    generic_name: 'Sodium chloride + Potassium chloride + Sodium citrate + Glucose',
    brand_names: ['ORS', 'Dioralyte', 'Pedialyte sachets'],
    category_slug: 'gastrointestinal',
    description: 'WHO-recommended oral rehydration therapy for diarrhoea and dehydration.',
    usage_info: 'Dissolve 1 sachet in 1 litre of clean water. Give small sips frequently, especially in children.',
    side_effects: 'No significant adverse effects at recommended doses.',
    dosage_form: 'other',
    strength: 'Standard WHO formula',
    requires_rx: false,
    nafdac_number: 'A4-5212',
    manufacturer: 'Emzor Pharmaceuticals',
  },

  // Respiratory
  {
    name: 'Salbutamol 100mcg Inhaler',
    generic_name: 'Salbutamol sulfate (Albuterol)',
    brand_names: ['Ventolin', 'Asthalin', 'Proventil'],
    category_slug: 'respiratory',
    description: 'Short-acting beta-2 agonist bronchodilator — relieves acute asthma symptoms and exercise-induced bronchoconstriction.',
    usage_info: '1–2 puffs (100–200 mcg) as needed for acute symptoms. Max 8 puffs/day. Use spacer for better delivery.',
    side_effects: 'Tremor, tachycardia, headache, palpitations. Hypokalaemia at high doses.',
    dosage_form: 'inhaler',
    strength: '100mcg/dose',
    requires_rx: true,
    nafdac_number: 'A4-6001',
    manufacturer: 'GSK Nigeria',
  },
  {
    name: 'Cetirizine 10mg Tablet',
    generic_name: 'Cetirizine dihydrochloride',
    brand_names: ['Zyrtec', 'Zirtec', 'Cetrizet'],
    category_slug: 'respiratory',
    description: 'Second-generation antihistamine for allergic rhinitis, urticaria, hay fever, and allergic conjunctivitis.',
    usage_info: 'Adults: 10 mg once daily. Take at night to reduce drowsiness. Reduce dose in renal impairment.',
    side_effects: 'Mild drowsiness, dry mouth, headache (less sedating than first-generation antihistamines).',
    dosage_form: 'tablet',
    strength: '10mg',
    requires_rx: false,
    nafdac_number: 'A4-6234',
    manufacturer: 'UCB Pharma Nigeria',
  },
];

// ─── 3. Demo Users ────────────────────────────────────────────────────────────

interface DemoUser {
  email: string;
  password: string;
  full_name: string;
  phone: string;
  role: 'admin' | 'pharmacy_staff' | 'patient';
  label: string;
}

const DEMO_USERS: DemoUser[] = [
  {
    email: 'admin@smartpharmacy.local',
    password: 'Admin1234!',
    full_name: 'System Administrator',
    phone: '+2348000000001',
    role: 'admin',
    label: 'Admin',
  },
  {
    email: 'staff@smartpharmacy.local',
    password: 'Staff1234!',
    full_name: 'Chukwuemeka Obi',
    phone: '+2348012345678',
    role: 'pharmacy_staff',
    label: 'Pharmacy Staff',
  },
  {
    email: 'patient@smartpharmacy.local',
    password: 'Patient1234!',
    full_name: 'Adaeze Okonkwo',
    phone: '+2348098765432',
    role: 'patient',
    label: 'Patient',
  },
];

// ─── 4. Demo Pharmacy ─────────────────────────────────────────────────────────

const DEMO_PHARMACY = {
  name: 'HealthFirst Pharmacy',
  slug: 'healthfirst-pharmacy',
  address: '14 Broad Street, Lagos Island',
  city: 'Lagos',
  state: 'Lagos State',
  country: 'NG',
  latitude: 6.4541,
  longitude: 3.3947,
  phone: '+2341234567890',
  email: 'info@healthfirst.ng',
  website: 'https://healthfirst.ng',
  status: 'approved',
  operating_hours: {
    mon: { open: '08:00', close: '20:00', closed: false },
    tue: { open: '08:00', close: '20:00', closed: false },
    wed: { open: '08:00', close: '20:00', closed: false },
    thu: { open: '08:00', close: '20:00', closed: false },
    fri: { open: '08:00', close: '20:00', closed: false },
    sat: { open: '09:00', close: '18:00', closed: false },
    sun: { open: '10:00', close: '15:00', closed: false },
  },
};

// ─── Seed Functions ───────────────────────────────────────────────────────────

async function seedCategories(): Promise<Record<string, string>> {
  logger.info('Seeding medicine categories...');

  const { error } = await supabase
    .from('medicine_categories')
    .upsert(CATEGORIES, { onConflict: 'slug', ignoreDuplicates: true });

  if (error) {
    logger.error({ error }, 'Failed to seed categories');
    throw error;
  }

  const { data, error: fetchErr } = await supabase
    .from('medicine_categories')
    .select('id, slug');

  if (fetchErr || !data?.length) {
    throw new Error('Categories not found after seed');
  }

  const map: Record<string, string> = {};
  data.forEach((c: { id: string; slug: string }) => { map[c.slug] = c.id; });

  logger.info({ count: data.length }, '✅ Categories seeded');
  return map;
}

async function seedMedicines(categoryMap: Record<string, string>): Promise<void> {
  logger.info('Seeding medicines...');

  let inserted = 0;
  let skipped = 0;

  for (const med of MEDICINES) {
    const { category_slug, ...rest } = med as typeof med & { category_slug: string };
    const category_id = categoryMap[category_slug];

    if (!category_id) {
      logger.warn({ category_slug }, 'Category not found — skipping medicine');
      skipped++;
      continue;
    }

    const { error } = await supabase
      .from('medicines')
      .upsert(
        { ...rest, category_id, brand_names: (rest as { brand_names?: string[] }).brand_names ?? [] },
        { onConflict: 'name', ignoreDuplicates: true }
      );

    if (error) {
      logger.warn({ name: rest.name, error: error.message }, 'Medicine insert skipped');
      skipped++;
    } else {
      inserted++;
    }
  }

  logger.info({ inserted, skipped }, '✅ Medicines seeded');
}

async function seedUser(user: DemoUser): Promise<{ profileId: string; authId: string } | null> {
  // Check if profile already exists
  const { data: existing } = await supabase
    .from('users')
    .select('id, auth_id')
    .eq('email', user.email)
    .maybeSingle();

  if (existing) {
    logger.info({ email: user.email }, `${user.label} already exists — skipping`);
    return { profileId: existing.id, authId: existing.auth_id };
  }

  // Create Supabase auth user (email pre-confirmed for dev)
  const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true, // skip email confirmation in dev
    phone: user.phone,
    phone_confirm: true,
  });

  if (authErr || !authData.user) {
    logger.error({ email: user.email, error: authErr?.message }, `Failed to create ${user.label} auth user`);
    return null;
  }

  const { data: profile, error: profileErr } = await supabase
    .from('users')
    .insert({
      auth_id: authData.user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      role: user.role,
      is_active: true,
      preferences: { notifications: true, default_radius_km: user.role === 'admin' ? 50 : 10 },
    })
    .select('id')
    .single();

  if (profileErr || !profile) {
    logger.error({ email: user.email, error: profileErr?.message }, `Failed to create ${user.label} profile`);
    await supabase.auth.admin.deleteUser(authData.user.id);
    return null;
  }

  logger.info(
    { email: user.email, password: user.password, role: user.role },
    `✅ ${user.label} created`
  );

  return { profileId: profile.id, authId: authData.user.id };
}

async function seedPharmacyAndInventory(staffProfileId: string): Promise<void> {
  // Check if pharmacy already exists
  const { data: existing } = await supabase
    .from('pharmacies')
    .select('id')
    .eq('slug', DEMO_PHARMACY.slug)
    .maybeSingle();

  let pharmacyId: string;

  if (existing) {
    logger.info('Demo pharmacy already exists — skipping creation');
    pharmacyId = existing.id;
  } else {
    const { data: pharmacy, error: pharmErr } = await supabase
      .from('pharmacies')
      .insert({
        ...DEMO_PHARMACY,
        owner_id: staffProfileId,
        approved_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (pharmErr || !pharmacy) {
      logger.error({ error: pharmErr?.message }, 'Failed to create demo pharmacy');
      return;
    }

    pharmacyId = pharmacy.id;
    logger.info({ pharmacyId, name: DEMO_PHARMACY.name }, '✅ Demo pharmacy created');
  }

  // Seed inventory — fetch all medicines and add them to the pharmacy
  const { data: medicines } = await supabase
    .from('medicines')
    .select('id, name')
    .eq('is_active', true)
    .limit(50);

  if (!medicines?.length) {
    logger.warn('No medicines found — run seed again after medicines are inserted');
    return;
  }

  // Check how many inventory items already exist
  const { count: existingCount } = await supabase
    .from('inventory')
    .select('*', { count: 'exact', head: true })
    .eq('pharmacy_id', pharmacyId);

  if (existingCount && existingCount > 0) {
    logger.info({ count: existingCount }, 'Inventory already seeded — skipping');
    return;
  }

  // Build inventory with realistic NGN prices
  const priceMap: Record<string, number> = {
    'Amoxicillin 500mg Capsule': 1250,
    'Ciprofloxacin 500mg Tablet': 2200,
    'Metronidazole 400mg Tablet': 850,
    'Paracetamol 500mg Tablet': 350,
    'Ibuprofen 400mg Tablet': 550,
    'Diclofenac 50mg Tablet': 750,
    'Artemether/Lumefantrine 20/120mg': 3800,
    'Chloroquine 250mg Tablet': 1100,
    'Vitamin C 1000mg Effervescent Tablet': 1500,
    'Folic Acid 5mg Tablet': 600,
    'Amlodipine 5mg Tablet': 2100,
    'Lisinopril 10mg Tablet': 2800,
    'Atorvastatin 20mg Tablet': 3200,
    'Metformin 500mg Tablet': 1800,
    'Glibenclamide 5mg Tablet': 1600,
    'Omeprazole 20mg Capsule': 1400,
    'Oral Rehydration Salt Sachet': 250,
    'Salbutamol 100mcg Inhaler': 4500,
    'Cetirizine 10mg Tablet': 900,
  };

  const inventoryItems = medicines.map((med: { id: string; name: string }) => ({
    pharmacy_id: pharmacyId,
    medicine_id: med.id,
    price: priceMap[med.name] ?? 1000,
    currency: 'NGN',
    stock_quantity: Math.floor(Math.random() * 90) + 10, // 10–100 units
    low_stock_threshold: 10,
    in_stock: true,
  }));

  const { error: invErr } = await supabase
    .from('inventory')
    .upsert(inventoryItems, { onConflict: 'pharmacy_id,medicine_id', ignoreDuplicates: true });

  if (invErr) {
    logger.error({ error: invErr.message }, 'Failed to seed inventory');
  } else {
    logger.info({ count: inventoryItems.length }, '✅ Inventory seeded');
  }
}

// ─── Main Entry ───────────────────────────────────────────────────────────────

async function seed() {
  logger.info('═══════════════════════════════════════════════');
  logger.info('  Smart Pharmacy — Database Seed Starting...  ');
  logger.info('═══════════════════════════════════════════════');

  try {
    // Step 1: Categories (must exist before medicines)
    const categoryMap = await seedCategories();

    // Step 2: Medicines
    await seedMedicines(categoryMap as Record<string, string>);

    // Step 3: Demo users
    const results: Record<string, { profileId: string; authId: string } | null> = {};
    for (const user of DEMO_USERS) {
      results[user.role] = await seedUser(user);
    }

    // Step 4: Pharmacy + inventory (requires staff user)
    const staffResult = results['pharmacy_staff'];
    if (staffResult) {
      await seedPharmacyAndInventory(staffResult.profileId);
    } else {
      logger.warn('Staff user not available — skipping pharmacy seed');
    }

    logger.info('');
    logger.info('═══════════════════════════════════════════════');
    logger.info('  ✅  Seed complete!                          ');
    logger.info('');
    logger.info('  Demo credentials:');
    for (const user of DEMO_USERS) {
      logger.info(`    ${user.label.padEnd(16)} ${user.email} / ${user.password}`);
    }
    logger.info('');
    logger.info('  API:    http://localhost:3001/api/v1');
    logger.info('  Docs:   http://localhost:3001/api-docs');
    logger.info('  Health: http://localhost:3001/health');
    logger.info('═══════════════════════════════════════════════');

    process.exit(0);
  } catch (err) {
    logger.error({ err }, '❌ Seed failed');
    process.exit(1);
  }
}

seed();
