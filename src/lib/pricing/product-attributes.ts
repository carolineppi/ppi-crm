export interface StoreCategoryDef {
  id: string;
  label: string;
  filterFields: string[];
}

export const STORE_CATEGORIES: StoreCategoryDef[] = [
  {
    id: 'toilet_paper',
    label: 'Toilet Paper Dispensers',
    filterFields: [
      'Product Configuration',
      'Tissue Format',
      'Dispenser Capacity',
      'Mounting',
      'Mounting Direction',
      'Material',
      'Finish',
      'Features',
    ],
  },
  {
    id: 'soap',
    label: 'Soap Dispensers',
    filterFields: [
      'Product Type',
      'Dispenses',
      'Dispenser Mechanism',
      'Refill System',
      'Dispenser Capacity',
      'Spout Length',
      'Mounting Style',
      'Mounting Direction',
      'Material Type',
      'Finish',
      'Features',
    ],
  },
  {
    id: 'mirrors',
    label: 'Mirrors',
    filterFields: [
      'Product Type',
      'Width',
      'Height',
      'Frame Type',
      'Frame Material',
      'Mirror Material',
      'Finish',
      'Mounting',
      'Tilt Type',
      'Lighting',
      'Features',
    ],
  },
  {
    id: 'grab_bars',
    label: 'Grab Bars',
    filterFields: [
      'Product Type',
      'Configuration',
      'Length',
      'Diameter',
      'Mounting / Flange Type',
      'Handing',
      'Material',
      'Finish / Grip Surface',
      'Application',
      'Features',
    ],
  },
  {
    id: 'baby_changing',
    label: 'Baby & Adult Changing Stations',
    filterFields: [
      'Product Type',
      'Rated Load Capacity',
      'Mounting Orientation',
      'Mounting',
      'Height Adjustment',
      'Material',
      'Finish / Color',
      'Features',
    ],
  },
  {
    id: 'hand_dryers',
    label: 'Hand Dryers',
    filterFields: [
      'Product Type',
      'Voltage',
      'Power Consumption',
      'Activation',
      'Drying Style',
      'Heat',
      'Dry Speed',
      'Decibel Range',
      'Mounting',
      'Accessibility',
      'Application',
      'Material',
      'Finish / Color',
      'Filtration',
      'Features',
    ],
  },
  {
    id: 'paper_towel',
    label: 'Paper Towel Dispensers',
    filterFields: [
      'Product Type',
      'Towel Format',
      'Dispensing Mechanism',
      'Power Source',
      'Towel Capacity',
      'Mounting',
      'Material',
      'Finish / Color',
      'Locking / Latch Type',
      'Features',
    ],
  },
  {
    id: 'combination_units',
    label: 'Combination Units',
    filterFields: [
      'Product Configuration',
      'Mounting',
      'Handing / Mounting Direction',
      'Access Type',
      'Dispensing Mechanism',
      'Power Source',
      'Paper Towel Capacity',
      'Toilet Paper Capacity',
      'Seat Cover Capacity',
      'Waste / Napkin Disposal Capacity',
      'Material',
      'Finish / Color',
      'Accessibility',
      'Features',
    ],
  },
  {
    id: 'coat_hooks',
    label: 'Coat Hooks & Shelves',
    filterFields: [
      'Product Type',
      'Configuration',
      'Number of Hooks',
      'Width',
      'Depth / Projection',
      'Mounting',
      'Mounting Hardware',
      'Material',
      'Finish / Color',
      'Application',
      'Features',
    ],
  },
  {
    id: 'shower_seats',
    label: 'Shower Seats',
    filterFields: [
      'Product Type',
      'Seat Shape',
      'Handing',
      'Operation',
      'Support Type',
      'Width',
      'Depth / Projection',
      'Weight Capacity',
      'Seat Material',
      'Frame Material',
      'Finish / Color',
      'Accessibility',
      'Application',
      'Features',
    ],
  },
  {
    id: 'shower_curtain_rods',
    label: 'Shower Curtain Rods',
    filterFields: [
      'Product Type',
      'Rod Shape',
      'Length / Width',
      'Curtain Height',
      'Rod Diameter',
      'Mounting Style',
      'Duty Rating',
      'Material',
      'Finish / Color',
      'Curtain Gauge',
      'Hook Style',
      'Features',
    ],
  },
  {
    id: 'sanitary_napkin',
    label: 'Sanitary Napkin Disposal',
    filterFields: [
      'Product Type',
      'Mounting',
      'Access Type',
      'Disposal Capacity',
      'Vend Operation',
      'Product Capacity',
      'Material',
      'Finish / Color',
      'Accessibility',
      'Door / Lid Style',
      'Features',
    ],
  },
  {
    id: 'seat_covers',
    label: 'Seat Cover Dispensers',
    filterFields: [
      'Mounting',
      'Access Type',
      'Seat Cover Capacity',
      'Material',
      'Finish / Color',
      'Frame Style',
      'Locking',
      'Refill Style',
      'Features',
    ],
  },
  {
    id: 'healthcare',
    label: 'Healthcare Accessories',
    filterFields: [
      'Product Type',
      'Mounting',
      'Wall Thickness',
      'Storage / Disposal Capacity',
      'Material',
      'Finish / Color',
      'Accessibility',
      'Locking / Interlock',
      'Features',
    ],
  },
  {
    id: 'waste_receptacles',
    label: 'Waste Receptacles',
    filterFields: [
      'Product Type',
      'Waste Capacity',
      'Mounting',
      'Depth / Projection',
      'Frame Style',
      'Handing / Mounting Direction',
      'Opening / Cover Type',
      'Liner / Receptacle Type',
      'Material',
      'Finish / Color',
      'Accessibility',
      'Features',
    ],
  },
  {
    id: 'spare_parts',
    label: 'Spare Parts',
    filterFields: [
      'Product Type',
      'Material',
      'Finish / Color',
      'Features',
    ],
  },
  {
    id: 'uncategorized',
    label: 'Uncategorized',
    filterFields: [
      'Product Type',
      'Mounting',
      'Material',
      'Finish / Color',
      'Features',
    ],
  },
];

export const STORE_CATEGORY_MAP = new Map<string, StoreCategoryDef>(
  STORE_CATEGORIES.map((c) => [c.id, c])
);

export interface ExtractedProductData {
  categoryId: string | null;
  categoryLabel: string | null;
  attributes: Record<string, string[]>;
}

function addAttr(map: Record<string, string[]>, key: string, val: string | null | undefined) {
  const clean = (val || '').trim();
  if (!clean) return;
  if (!map[key]) map[key] = [];
  if (!map[key].includes(clean)) map[key].push(clean);
}

export function classifyStoreCategory(text: string): string | null {
  const t = text.toLowerCase();

  // Combination units (multi-function: towel+waste, towel+waste+dryer, seat cover + tissue + disposal, etc.)
  const hasTowel = /paper[\s-]*towel|towel\s*dispenser/.test(t);
  const hasWaste = /waste\s*receptacle|\/waste|waste\s*bin/.test(t);
  const hasDryer = /hand\s*dryer/.test(t);
  const hasSeatCover = /seat\s*cover/.test(t);
  const hasTissue = /toilet\s*tissue|toilet\s*paper|dual[\s-]*roll|toilet\s*roll/.test(t);
  const hasNapkin = /napkin\s*disposal|sanitary\s*napkin/.test(t);
  if (
    (hasTowel && hasWaste) ||
    (hasTowel && hasDryer) ||
    (hasSeatCover && hasTissue) ||
    (hasSeatCover && hasNapkin) ||
    (hasTissue && hasNapkin) ||
    /combination|3-in-1/.test(t)
  ) {
    return 'combination_units';
  }

  if (/changing\s*station|diaper\s*deck|baby\s*changing|adult\s*changing/.test(t)) {
    return 'baby_changing';
  }
  if (/grab\s*bar|swing[\s-]*up\s*bar/.test(t)) {
    return 'grab_bars';
  }
  if (/shower\s*seat|folding.*seat|dressing\s*area\s*seat|bath\s*seat/.test(t)) {
    return 'shower_seats';
  }
  if (/curtain\s*rod|shower\s*rod|shower\s*curtain|vinyl\s*curtain/.test(t)) {
    return 'shower_curtain_rods';
  }
  if (/medicine\s*cabinet|specimen\s*pass|sharps\s*disposal|bedpan|urinal\s*bottle|iv\s*hook/.test(t)) {
    return 'healthcare';
  }
  if (/hand\s*dryer/.test(t)) {
    return 'hand_dryers';
  }
  if (/soap\s*dispenser|lotion\s*dispenser|sanitizer\s*dispenser/.test(t)) {
    return 'soap';
  }
  if (/mirror/.test(t)) {
    return 'mirrors';
  }
  if (/seat\s*cover/.test(t)) {
    return 'seat_covers';
  }
  if (/napkin\s*disposal|sanitary\s*napkin|tampon\s*vendor|feminine/.test(t)) {
    return 'sanitary_napkin';
  }
  if (/paper[\s-]*towel|towel\s*dispenser/.test(t)) {
    return 'paper_towel';
  }
  if (/toilet\s*tissue|toilet\s*paper|toilet\s*roll|bath\s*tissue/.test(t)) {
    return 'toilet_paper';
  }
  if (/waste\s*receptacle|waste\s*chute|waste\s*door|trash|wastebasket/.test(t)) {
    return 'waste_receptacles';
  }
  if (/hook|shelf|mop.*holder|broom.*holder|utility\s*shelf|towel\s*pin|towel\s*bar|toilet\s*brush|mobile\s*device\s*holder/.test(t)) {
    return 'coat_hooks';
  }
  if (
    /spare\s*part|replacement|repair\s*kit|service\s*kit|anchor|flange|mounting\s*kit|mounting\s*bracket|clamp|screw|hinge|latch|spindle|roller|key\b|pump\b|valve|gasket|motor\b|sensor\b|transformer|power\s*supply|liner\b|receptacle\s*insert|bottle\b|reservoir/.test(
      t
    )
  ) {
    return 'spare_parts';
  }
  return 'uncategorized';
}

export function extractProductAttributes(item: {
  sku?: string | null;
  description?: string | null;
  category?: string | null;
  equivalent_group?: string | null;
}): ExtractedProductData {
  const sku = String(item.sku || '').trim();
  const desc = String(item.description || '').trim();
  const combined = `${desc} ${item.category || ''} ${item.equivalent_group || ''}`.trim();
  const lower = combined.toLowerCase();
  const skuUpper = sku.toUpperCase();

  const categoryId = classifyStoreCategory(combined);
  const categoryDef = categoryId ? STORE_CATEGORY_MAP.get(categoryId) : null;
  const attrs: Record<string, string[]> = {};

  if (!categoryId || !categoryDef) {
    return { categoryId: null, categoryLabel: null, attributes: attrs };
  }

  // --- Shared extractions ---
  const mountingVal = /partition[\s-]*mounted/.test(lower)
    ? 'Partition-Mounted'
    : /countertop[\s-]*mounted|for\s*countertops/.test(lower)
      ? 'Countertop / Deck-Mounted'
      : /deck[\s-]*mounted/.test(lower)
        ? 'Deck-Mounted'
        : /semi[\s-]*recessed/.test(lower)
          ? 'Semi-Recessed'
          : /\brecessed\b/.test(lower)
            ? 'Recessed'
            : /surface[\s-]*mounted/.test(lower)
              ? 'Surface-Mounted'
              : /wall[\s-]*mounted/.test(lower)
                ? 'Wall-Mounted'
                : /free[\s-]*standing|floor[\s-]*standing/.test(lower)
                  ? 'Freestanding'
                  : null;

  const materialVal = /stainless\s*steel|\bstll\b/.test(lower)
    ? 'Stainless Steel'
    : /solid\s*phenolic|\bphenolic\b/.test(lower)
      ? 'Solid Phenolic'
      : /\babs\b|plastic|polyethylene|hdpe/.test(lower)
        ? 'Plastic / ABS'
        : /vinyl[\s-]*coated/.test(lower)
          ? 'Vinyl-Coated'
          : /padded/.test(lower)
            ? 'Padded'
            : /brass/.test(lower)
              ? 'Brass'
              : /aluminum/.test(lower)
                ? 'Aluminum'
                : null;

  const finishVal =
    skuUpper.endsWith('.MBLK') || /matte\s*black/.test(lower)
      ? 'Matte Black'
      : skuUpper.endsWith('.99') || /peened/.test(lower)
        ? 'Peened Grip'
        : /2-tone\s*black\/grey|two-tone/.test(lower)
          ? '2-Tone Black/Grey'
          : /all\s*black/.test(lower)
            ? 'Black'
            : /bright\s*polished|bright\s*finish/.test(lower)
              ? 'Bright Polished'
              : /satin\s*finish|\bsatin\b/.test(lower)
                ? 'Satin'
                : /white/.test(lower)
                  ? 'White'
                  : /grey|gray/.test(lower)
                    ? 'Grey'
                    : null;

  const handingVal = /reversible/.test(lower)
    ? 'Reversible (LH/RH)'
    : /right\s*hand|\brh\b/.test(lower)
      ? 'Right Hand'
      : /left\s*hand|\blh\b|\bleft\b/.test(lower)
        ? 'Left Hand'
        : null;

  const capacityFlOz = desc.match(/(\d+(?:\.\d+)?)\s*-?\s*fl\.?\s*oz\.?/i);
  const capacityGal = desc.match(/(\d+(?:\.\d+)?)\s*-?\s*gal\.?/i);
  const capacityTowel = desc.match(/(\d{3,4})\s*(c-fold|multifold|singlefold)/i);
  const dimPair = desc.match(/(\d+(?:-\d+\/\d+)?)\s*"\s*x\s*(\d+(?:-\d+\/\d+)?)\s*"/i);
  const singleInch = desc.match(/\b(\d{2}(?:-\d+\/\d+)?)\s*"/) || sku.match(/[xX](\d{2})\b/);
  const voltageMatch = combined.match(/\b(110-240V|115V|120V|208V|230V|240V|277V)\b/i);

  // Map shared values to the category's exact filterFields
  const fields = new Set(categoryDef.filterFields);

  if (mountingVal) {
    if (fields.has('Mounting')) addAttr(attrs, 'Mounting', mountingVal);
    if (fields.has('Mounting Style')) addAttr(attrs, 'Mounting Style', mountingVal);
  }
  if (materialVal) {
    if (fields.has('Material')) addAttr(attrs, 'Material', materialVal);
    if (fields.has('Material Type')) addAttr(attrs, 'Material Type', materialVal);
    if (fields.has('Seat Material')) addAttr(attrs, 'Seat Material', materialVal);
  }
  if (finishVal) {
    if (fields.has('Finish')) addAttr(attrs, 'Finish', finishVal);
    if (fields.has('Finish / Color')) addAttr(attrs, 'Finish / Color', finishVal);
    if (fields.has('Finish / Grip Surface')) addAttr(attrs, 'Finish / Grip Surface', finishVal);
  }
  if (handingVal) {
    if (fields.has('Handing')) addAttr(attrs, 'Handing', handingVal);
    if (fields.has('Handing / Mounting Direction')) {
      addAttr(attrs, 'Handing / Mounting Direction', handingVal);
    }
  }

  // Common features
  if (/ada|accessible/.test(lower)) {
    if (fields.has('Accessibility')) addAttr(attrs, 'Accessibility', 'ADA Compliant');
    else addAttr(attrs, 'Features', 'ADA Compliant');
  }
  if (/tumbler\s*lock|keyed|lock/.test(lower)) {
    if (fields.has('Locking / Latch Type')) addAttr(attrs, 'Locking / Latch Type', 'Tumbler Lock');
    else if (fields.has('Locking')) addAttr(attrs, 'Locking', 'Tumbler Lock');
    else if (fields.has('Locking / Interlock')) addAttr(attrs, 'Locking / Interlock', 'Keyed Lock');
    else addAttr(attrs, 'Features', 'Tumbler Lock');
  }
  if (/heavy[\s-]*duty/.test(lower)) {
    if (fields.has('Duty Rating')) addAttr(attrs, 'Duty Rating', 'Heavy-Duty');
    else addAttr(attrs, 'Features', 'Heavy-Duty');
  }
  if (/controlled\s*delivery/.test(lower)) addAttr(attrs, 'Features', 'Controlled Delivery');
  if (/hood/.test(lower)) addAttr(attrs, 'Features', 'With Hood');
  if (/utility\s*shelf|with.*shelf/.test(lower)) addAttr(attrs, 'Features', 'With Shelf');
  if (/bumper/.test(lower)) addAttr(attrs, 'Features', 'With Bumper');
  if (/hepa/.test(lower)) {
    if (fields.has('Filtration')) addAttr(attrs, 'Filtration', 'HEPA Filter');
    else addAttr(attrs, 'Features', 'HEPA Filter');
  }

  // --- Category-specific extractions ---
  if (categoryId === 'toilet_paper') {
    if (/single[\s-]*roll/.test(lower)) addAttr(attrs, 'Dispenser Capacity', 'Single Roll');
    else if (/double[\s-]*roll|dual[\s-]*roll/.test(lower)) {
      addAttr(attrs, 'Dispenser Capacity', 'Double Roll');
    } else if (/multi[\s-]*roll/.test(lower)) {
      addAttr(attrs, 'Dispenser Capacity', 'Multi-Roll');
    } else if (/jumbo/.test(lower)) {
      addAttr(attrs, 'Dispenser Capacity', 'Jumbo Roll');
    }
    if (/folded/.test(lower)) addAttr(attrs, 'Tissue Format', 'Folded');
    else if (/jumbo/.test(lower)) addAttr(attrs, 'Tissue Format', 'Jumbo Roll');
    else if (/roll|toilet\s*tissue/.test(lower)) addAttr(attrs, 'Tissue Format', 'Standard Roll');
  }

  if (categoryId === 'soap') {
    if (/automatic|touchless|sensor/.test(lower)) {
      addAttr(attrs, 'Dispenser Mechanism', 'Automatic / Touchless');
    } else if (/push|manual/.test(lower)) {
      addAttr(attrs, 'Dispenser Mechanism', 'Manual Push');
    }
    if (/foam/.test(lower)) addAttr(attrs, 'Dispenses', 'Foam Soap');
    else if (/liquid/.test(lower)) addAttr(attrs, 'Dispenses', 'Liquid Soap');
    if (capacityFlOz) addAttr(attrs, 'Dispenser Capacity', `${capacityFlOz[1]} fl. oz.`);
    if (/bulk|top[\s-]*fill/.test(lower)) addAttr(attrs, 'Refill System', 'Bulk / Top-Fill');
    else if (/cartridge/.test(lower)) addAttr(attrs, 'Refill System', 'Cartridge');
  }

  if (categoryId === 'mirrors') {
    if (dimPair) {
      addAttr(attrs, 'Width', `${dimPair[1]}"`);
      addAttr(attrs, 'Height', `${dimPair[2]}"`);
    }
    if (/frameless/.test(lower)) addAttr(attrs, 'Frame Type', 'Frameless');
    else if (/channel\s*frame/.test(lower)) addAttr(attrs, 'Frame Type', 'Channel Frame');
    else if (/angle\s*frame/.test(lower)) addAttr(attrs, 'Frame Type', 'Angle Frame');
    if (/tilt/.test(lower)) addAttr(attrs, 'Tilt Type', 'Fixed / Tilted');
    if (/led|lighted/.test(lower)) addAttr(attrs, 'Lighting', 'LED');
  }

  if (categoryId === 'grab_bars') {
    if (/swing[\s-]*up/.test(lower)) addAttr(attrs, 'Configuration', 'Swing-Up');
    else if (/l-shape|l-shaped|90\s*degree|2-wall|two-wall/.test(lower)) {
      addAttr(attrs, 'Configuration', 'L-Shaped / 2-Wall');
    } else if (/straight/.test(lower) || skuUpper.includes('9806')) {
      addAttr(attrs, 'Configuration', 'Straight');
    }
    if (dimPair) {
      addAttr(attrs, 'Length', `${dimPair[1]}" x ${dimPair[2]}"`);
    } else if (singleInch) {
      addAttr(attrs, 'Length', `${singleInch[1]}"`);
    }
    if (/1-1\/4"|32mm/.test(lower)) addAttr(attrs, 'Diameter', '1-1/4"');
    else if (/1-1\/2"|38mm/.test(lower)) addAttr(attrs, 'Diameter', '1-1/2"');
    if (/concealed/.test(lower)) addAttr(attrs, 'Mounting / Flange Type', 'Concealed Flange');
    else if (/exposed/.test(lower)) addAttr(attrs, 'Mounting / Flange Type', 'Exposed Flange');
    if (/shower|tub/.test(lower)) addAttr(attrs, 'Application', 'Tub / Shower');
    else if (/toilet\s*compt/.test(lower)) addAttr(attrs, 'Application', 'Toilet Compartment');
  }

  if (categoryId === 'baby_changing') {
    if (/horizontal/.test(lower)) addAttr(attrs, 'Mounting Orientation', 'Horizontal');
    else if (/vertical/.test(lower)) addAttr(attrs, 'Mounting Orientation', 'Vertical');
    if (/adult/.test(lower)) addAttr(attrs, 'Product Type', 'Adult Changing Station');
    else if (/liner/.test(lower)) addAttr(attrs, 'Product Type', 'Station Liners');
    else addAttr(attrs, 'Product Type', 'Baby Changing Station');
  }

  if (categoryId === 'hand_dryers') {
    if (voltageMatch) addAttr(attrs, 'Voltage', voltageMatch[1].toUpperCase());
    if (/automatic|sensor|touchless/.test(lower)) addAttr(attrs, 'Activation', 'Automatic Sensor');
    else if (/push/.test(lower)) addAttr(attrs, 'Activation', 'Push Button');
    if (/high[\s-]*speed/.test(lower)) addAttr(attrs, 'Dry Speed', 'High-Speed');
  }

  if (categoryId === 'paper_towel') {
    if (/c-fold.*multifold|c-fold\s*or\s*multifold/.test(lower)) {
      addAttr(attrs, 'Towel Format', 'C-Fold / Multifold');
    } else if (/singlefold/.test(lower)) {
      addAttr(attrs, 'Towel Format', 'Singlefold');
    } else if (/roll/.test(lower)) {
      addAttr(attrs, 'Towel Format', 'Roll Towel');
    }
    if (/automatic|sensor|touchless/.test(lower)) {
      addAttr(attrs, 'Dispensing Mechanism', 'Automatic / Touchless');
      addAttr(attrs, 'Power Source', 'Electric / Battery');
    } else {
      addAttr(attrs, 'Dispensing Mechanism', 'Manual');
    }
    if (capacityTowel) addAttr(attrs, 'Towel Capacity', `${capacityTowel[1]} Towels`);
  }

  if (categoryId === 'combination_units') {
    if (/dual[\s-]*roll/.test(lower)) addAttr(attrs, 'Toilet Paper Capacity', 'Dual-Roll');
    if (capacityGal) addAttr(attrs, 'Waste / Napkin Disposal Capacity', `${capacityGal[1]} Gal.`);
    const isTowel = /paper[\s-]*towel|towel\s*dispenser/.test(lower);
    const isWaste = /waste\s*receptacle|\/waste|waste\s*bin/.test(lower);
    const isDryer = /hand\s*dryer/.test(lower);
    if (/seat\s*cover/.test(lower)) addAttr(attrs, 'Product Configuration', 'Seat Cover Combo');
    else if (isTowel && isWaste && isDryer) {
      addAttr(attrs, 'Product Configuration', '3-in-1 Towel / Waste / Dryer');
    } else if (isTowel && isWaste) {
      addAttr(attrs, 'Product Configuration', 'Towel & Waste Combo');
    }
  }

  if (categoryId === 'coat_hooks') {
    if (/double/.test(lower)) addAttr(attrs, 'Number of Hooks', '2 Hooks (Double)');
    else if (/single/.test(lower)) addAttr(attrs, 'Number of Hooks', '1 Hook (Single)');
    if (/utility\s*shelf|shelf/.test(lower)) addAttr(attrs, 'Product Type', 'Shelf');
    else if (/robe\s*hook/.test(lower)) addAttr(attrs, 'Product Type', 'Robe Hook');
    else if (/coat\s*hook|clothes\s*hook/.test(lower)) addAttr(attrs, 'Product Type', 'Coat / Clothes Hook');
    if (/exposed/.test(lower)) addAttr(attrs, 'Mounting Hardware', 'Exposed Mounting');
  }

  if (categoryId === 'shower_seats') {
    if (/folding/.test(lower)) addAttr(attrs, 'Operation', 'Folding');
    if (/l-shape|l-shaped/.test(lower)) addAttr(attrs, 'Seat Shape', 'L-Shaped');
    else if (/rectangular/.test(lower)) addAttr(attrs, 'Seat Shape', 'Rectangular');
    if (/dressing/.test(lower)) addAttr(attrs, 'Application', 'Shower / Dressing Area');
    else addAttr(attrs, 'Application', 'Shower');
  }

  if (categoryId === 'shower_curtain_rods') {
    if (singleInch) addAttr(attrs, 'Length / Width', `${singleInch[1]}"`);
    if (/1-1\/4"|1"/.test(lower)) {
      const m = lower.match(/(1-1\/4"|1")/);
      if (m) addAttr(attrs, 'Rod Diameter', m[1]);
    }
  }

  if (categoryId === 'sanitary_napkin') {
    if (capacityGal) addAttr(attrs, 'Disposal Capacity', `${capacityGal[1]} Gal.`);
    if (/vendor/.test(lower)) addAttr(attrs, 'Product Type', 'Napkin / Tampon Vendor');
    else addAttr(attrs, 'Product Type', 'Napkin Disposal');
  }

  if (categoryId === 'waste_receptacles') {
    if (capacityGal) addAttr(attrs, 'Waste Capacity', `${capacityGal[1]} Gal.`);
    if (/chute/.test(lower)) addAttr(attrs, 'Product Type', 'Waste Chute');
    else if (/door/.test(lower)) addAttr(attrs, 'Product Type', 'Waste Door');
    else addAttr(attrs, 'Product Type', 'Waste Receptacle');
  }

  if (categoryId === 'healthcare') {
    if (/medicine\s*cabinet/.test(lower)) addAttr(attrs, 'Product Type', 'Medicine Cabinet');
    else if (/specimen/.test(lower)) addAttr(attrs, 'Product Type', 'Specimen Pass-Through');
    else if (/sharps/.test(lower)) addAttr(attrs, 'Product Type', 'Sharps Disposal');
    const shelvesMatch = lower.match(/(\d+)\s*shelves/);
    if (shelvesMatch) addAttr(attrs, 'Storage / Disposal Capacity', `${shelvesMatch[1]} Shelves`);
  }

  return {
    categoryId: categoryDef.id,
    categoryLabel: categoryDef.label,
    attributes: attrs,
  };
}
