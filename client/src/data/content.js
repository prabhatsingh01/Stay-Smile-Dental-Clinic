// Representative stock photography (Unsplash licence) used until the clinic uploads its own photos in Admin › Settings › Gallery.
// The files are stored in the project at server/uploads/site/ and served from /uploads/site/:
//   <id>.webp (up to 1600 px wide), <id>-640.webp (640 px, phones and small cards) and the original <id>.jpg
//   (kept for social-media previews, which do not all accept WebP).
/** WebP image URL; pass the largest width it is shown at to get the small file for small slots. */
export const img = (id, w) => `/uploads/site/${id}${w && w <= 700 ? '-640' : ''}.webp`;
/** srcSet for responsive images: the browser picks the 640 px or the full file. */
export const imgSet = (id) => `/uploads/site/${id}-640.webp 640w, /uploads/site/${id}.webp 1200w`;
/** The original JPEG (Open Graph images). */
export const imgJpg = (id) => `/uploads/site/${id}.jpg`;

export const PHOTOS = {
  hero: '1629909613654-28e377c37b09',
  room: '1629909615184-74f495363b67',
  roomOrange: '1598256989800-fe5f95da9787',
  roomWide: '1609207825181-52d3214556dd',
  equipment: '1551076805-e1869033e561',
  consult: '1606811841689-23dfddce3e95',
  treating: '1588776814546-daab30f310ce',
  xray: '1588776814546-1ffcf47267a5',
  exam: '1606811971618-4486d14f3f99',
  tools: '1606265752439-1f18756aa5fc',
  procedure: '1598531228433-d9f0cb960816',
  scan: '1600170311833-c2cf5280ce49',
  models: '1593022356769-11f762e25ed9',
  aligner: '1609840114035-3c981b782dfe',
  hygiene: '1607613009820-a29f7bb81c04',
  dentist: '1588776813677-77aaf5595b83',
};

export const TREATMENTS = [
  {
    slug: 'root-canal-treatment',
    name: 'Root Canal Treatment (RCT)',
    short: 'Treats infection or inflammation inside the tooth so that the natural tooth can often be kept.',
    photo: PHOTOS.xray,
    icon: 'Activity',
    description:
      'Root canal treatment is recommended when the soft tissue inside a tooth (the pulp) becomes inflamed or infected, often because of deep decay, a crack or an injury. The dentist removes the affected pulp, cleans and shapes the canals, and seals them. A crown is frequently advised afterwards to protect the treated tooth.',
    benefits: ['Aims to save your natural tooth', 'Helps relieve pain caused by pulp infection', 'Stops infection from spreading further', 'Restores normal chewing once completed'],
    process: ['Examination and X-ray', 'Local anaesthesia for comfort', 'Cleaning and shaping of the canals', 'Sealing, followed by a filling or crown'],
  },
  {
    slug: 'tooth-extraction',
    name: 'Tooth Extraction',
    short: 'Gentle removal of a tooth that is badly damaged, decayed or causing problems.',
    photo: PHOTOS.exam,
    icon: 'Minus',
    description:
      'An extraction may be suggested when a tooth is too damaged to repair, is loose because of gum disease, or is affecting neighbouring teeth. The area is numbed first, and you receive clear aftercare instructions to help healing. Options for replacing the tooth can be discussed afterwards.',
    benefits: ['Removes a source of pain or infection', 'Protects surrounding teeth and gums', 'Performed under local anaesthesia', 'Clear aftercare guidance for healing'],
    process: ['Assessment and X-ray if needed', 'Local anaesthesia', 'Careful removal of the tooth', 'Aftercare advice and review'],
  },
  {
    slug: 'surgical-tooth-extraction',
    name: 'Surgical Tooth Extraction',
    short: 'For impacted, broken or hard-to-reach teeth, including wisdom teeth.',
    photo: PHOTOS.treating,
    icon: 'Scissors',
    description:
      'A surgical extraction is used when a tooth cannot be removed simply, for example an impacted wisdom tooth, a tooth broken at the gum line, or one with curved roots. It involves a small opening in the gum and sometimes sectioning the tooth, followed by stitches where needed.',
    benefits: ['Addresses impacted or broken teeth', 'Can relieve pressure and recurring swelling', 'Planned with X-ray assessment', 'Detailed post-operative instructions'],
    process: ['Clinical and X-ray evaluation', 'Local anaesthesia', 'Surgical removal and stitches if required', 'Follow-up visit to check healing'],
  },
  {
    slug: 'gic-dental-fillings',
    name: 'GIC Dental Fillings',
    short: 'Tooth-coloured glass ionomer fillings that bond to the tooth and release fluoride.',
    photo: PHOTOS.procedure,
    icon: 'Square',
    description:
      'Glass ionomer cement (GIC) is a tooth-coloured filling material that chemically bonds to the tooth and releases fluoride over time. It is often used for small cavities, cavities near the gum line and for children’s teeth.',
    benefits: ['Tooth-coloured appearance', 'Releases fluoride', 'Bonds directly to the tooth', 'Suitable for many small cavities'],
    process: ['Examination of the cavity', 'Removal of decay', 'Placement of GIC filling', 'Shaping and polishing'],
  },
  {
    slug: 'laser-dental-fillings',
    name: 'Laser Dental Fillings',
    short: 'Cavity treatment where a dental laser may be used to prepare the tooth.',
    photo: PHOTOS.tools,
    icon: 'Zap',
    description:
      'In suitable cases, a dental laser can be used to remove decay and prepare the tooth before a filling is placed. Many patients find it quieter than a conventional drill. Your dentist will advise whether a laser approach is appropriate for your tooth.',
    benefits: ['Often quieter than a drill', 'Precise removal of decay', 'May reduce the need for anaesthesia in some cases', 'Finished with a tooth-coloured filling'],
    process: ['Assessment of suitability', 'Laser preparation of the cavity', 'Filling placement', 'Bite check and polishing'],
  },
  {
    slug: 'teeth-scaling-and-cleaning',
    name: 'Teeth Scaling and Cleaning',
    short: 'Professional removal of plaque and tartar to support healthy gums.',
    photo: PHOTOS.hygiene,
    icon: 'Sparkles',
    description:
      'Scaling removes hardened plaque (tartar) from above and below the gum line that brushing cannot remove, and polishing smooths the tooth surfaces. Regular professional cleaning is an important part of preventing gum disease and keeping your mouth fresh.',
    benefits: ['Removes tartar and surface stains', 'Supports healthier gums', 'Helps with bad breath', 'Personalised home-care advice'],
    process: ['Gum and oral hygiene check', 'Ultrasonic scaling', 'Polishing', 'Brushing and flossing guidance'],
  },
  {
    slug: 'removable-partial-dentures',
    name: 'Removable Partial Dentures (RPD)',
    short: 'Custom removable replacements for one or more missing teeth.',
    photo: PHOTOS.scan,
    icon: 'Layers',
    description:
      'A removable partial denture replaces missing teeth while your remaining natural teeth stay in place. It is made from impressions of your mouth and can be taken out for cleaning. It can help with chewing, speech and appearance.',
    benefits: ['Replaces several missing teeth', 'Removable for easy cleaning', 'Helps prevent other teeth shifting', 'Made to fit your mouth'],
    process: ['Examination and impressions', 'Bite registration', 'Trial fitting', 'Final fitting and adjustments'],
  },
  {
    slug: 'complete-dentures',
    name: 'Complete Dentures',
    short: 'Full sets of replacement teeth for the upper jaw, lower jaw or both.',
    photo: PHOTOS.dentist,
    icon: 'Smile',
    description:
      'Complete dentures replace all the teeth in an arch. They are made after careful measurements and trial fittings so that they look natural and fit comfortably. Adjustment visits help you get used to them.',
    benefits: ['Restores the look of a full smile', 'Helps with chewing and speech', 'Supports the lips and cheeks', 'Adjusted for comfort'],
    process: ['Impressions and measurements', 'Bite and tooth-shade selection', 'Wax trial', 'Delivery and follow-up adjustments'],
  },
  {
    slug: 'dental-crowns',
    name: 'Dental Crowns',
    short: 'Caps that cover and protect a weakened, broken or root-canal-treated tooth.',
    photo: PHOTOS.consult,
    icon: 'Crown',
    description:
      'A crown covers the whole visible part of a tooth to protect it and restore its shape. Crowns are commonly placed after root canal treatment or on teeth with large fillings or fractures. Different materials are available, and the dentist will explain the options.',
    benefits: ['Protects a weakened tooth', 'Restores shape and function', 'Tooth-coloured options available', 'Commonly used after RCT'],
    process: ['Tooth preparation', 'Impression or scan', 'Temporary crown if needed', 'Fitting of the final crown'],
  },
  {
    slug: 'dental-bridges',
    name: 'Dental Bridges',
    short: 'A fixed way to replace one or more missing teeth using neighbouring teeth for support.',
    photo: PHOTOS.roomOrange,
    icon: 'Link',
    description:
      'A bridge fills the gap left by a missing tooth with an artificial tooth held in place by crowns on the teeth on either side. Unlike a denture, it is fixed and is not removed for cleaning.',
    benefits: ['Fixed, non-removable replacement', 'Restores your smile and bite', 'Helps prevent teeth from drifting', 'Natural-looking options'],
    process: ['Assessment of supporting teeth', 'Preparation and impressions', 'Temporary bridge', 'Fitting of the final bridge'],
  },
  {
    slug: 'orthodontics-and-braces',
    name: 'Orthodontics and Braces',
    short: 'Treatment to straighten teeth and improve the bite.',
    photo: PHOTOS.aligner,
    icon: 'AlignCenter',
    description:
      'Orthodontic treatment uses braces or aligners to gradually move teeth into better positions. It can address crowding, gaps and bite problems for children and adults. Treatment length depends on each case and is explained at consultation.',
    benefits: ['Straighter, more even teeth', 'Can improve bite function', 'Teeth that are easier to clean', 'Options discussed for your case'],
    process: ['Orthodontic assessment and records', 'Treatment planning', 'Placement of braces or aligners', 'Regular adjustment visits'],
  },
  {
    slug: 'dental-implants',
    name: 'Dental Implants',
    short: 'A fixed replacement for missing teeth, anchored in the jawbone.',
    photo: PHOTOS.models,
    icon: 'Anchor',
    description:
      'A dental implant is a small post placed in the jawbone that supports a crown, bridge or denture. Suitability depends on your general health and bone levels, which are assessed before treatment. The process usually takes place over several visits.',
    benefits: ['Fixed replacement for missing teeth', 'Does not rely on neighbouring teeth', 'Natural-looking crown on top', 'Planned after detailed assessment'],
    process: ['Consultation and X-rays', 'Implant placement', 'Healing period', 'Fitting of the crown or prosthesis'],
  },
];

// 'Check-up' added Dec 2026 (Update 3) for billing; existing options are unchanged.
export const TREATMENT_NAMES = [...TREATMENTS.map((t) => t.name), 'Check-up', 'General Consultation / Check-up', 'Other'];

export const WHY_US = [
  { title: 'Personalised Dental Care', text: 'Treatment plans shaped around your needs, comfort and questions.', icon: 'HeartHandshake' },
  { title: 'Multiple Dental Treatment Options', text: 'From fillings and root canals to dentures, crowns, braces and implants.', icon: 'LayoutGrid' },
  { title: 'Patient-Friendly Environment', text: 'A calm, welcoming clinic where every step is explained clearly.', icon: 'Smile' },
  { title: 'Convenient Location', text: 'On Hanuman Mandir Road, GD Colony, Mayur Vihar Phase III, Delhi.', icon: 'MapPin' },
  { title: 'Appointment-Based Consultation', text: 'Book a time that suits you and spend less time waiting.', icon: 'CalendarCheck' },
  { title: 'Focus on Oral Hygiene', text: 'Practical guidance to help you keep teeth and gums healthy at home.', icon: 'ShieldCheck' },
];

// Shown until the clinic uploads its own gallery photos.
export const DEFAULT_GALLERY = [
  { id: 'd1', url: img(PHOTOS.hero, 1200), category: 'interior', caption: 'Reception and waiting area' },
  { id: 'd2', url: img(PHOTOS.room, 1200), category: 'interior', caption: 'Bright, clean clinic interior' },
  { id: 'd3', url: img(PHOTOS.roomOrange, 1200), category: 'treatment_rooms', caption: 'Dental treatment room' },
  { id: 'd4', url: img(PHOTOS.roomWide, 1200), category: 'treatment_rooms', caption: 'Treatment chair and setup' },
  { id: 'd5', url: img(PHOTOS.equipment, 1200), category: 'equipment', caption: 'Dental equipment' },
  { id: 'd6', url: img(PHOTOS.tools, 1200), category: 'equipment', caption: 'Sterile dental instruments' },
  { id: 'd7', url: img(PHOTOS.scan, 1200), category: 'equipment', caption: 'Digital dental imaging' },
  { id: 'd8', url: img(PHOTOS.consult, 1200), category: 'other', caption: 'Patient consultation' },
  { id: 'd9', url: img(PHOTOS.hygiene, 1200), category: 'other', caption: 'Oral hygiene essentials' },
];

export const GALLERY_CATEGORIES = [
  { key: 'all', label: 'All Photos' },
  { key: 'interior', label: 'Clinic Interior' },
  { key: 'treatment_rooms', label: 'Treatment Rooms' },
  { key: 'equipment', label: 'Dental Equipment' },
  { key: 'doctor', label: 'Doctor' },
  { key: 'other', label: 'Other Clinic Photos' },
];
