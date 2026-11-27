import { IncidentCategory, SupportedLanguage } from "@/types/zeroeye";

export interface FieldUiCopy {
  recordHeading: string;
  recordSubheading: string;
  preFlightBtn: string;
  liveCamera: string;
  retakePhoto: string;
  snapPhotoToMask: string;
  loadImage: string;
  maskFace: string;
  maskVoterVin: string;
  verifyLocation: string;
  categoryLegend: string;
  languageLegend: string;
  notesLabel: string;
  notesPlaceholder: string;
  voiceDictation: string;
  stopMic: string;
  witnessLabel: string;
  submitBtn: string;
  submittingBtn: string;
  demoGpsToggle: string;
  categories: Record<IncidentCategory, string>;
}

/**
 * Multilingual Field Capture UI dictionary across Nigeria's 5 major civic languages.
 * Enables low-literacy and non-English field observers to navigate capture, redaction,
 * and reporting without relying exclusively on English legal terminology.
 */
export const FIELD_UI_COPY: Record<SupportedLanguage, FieldUiCopy> = {
  English: {
    recordHeading: "Record Field Observation",
    recordSubheading:
      "Blurs bystander faces on your phone, checks your polling-unit zone privately, and saves offline if data drops.",
    preFlightBtn: "Setup Check",
    liveCamera: "Live Camera",
    retakePhoto: "Retake Photo",
    snapPhotoToMask: "Snap Photo to Blur",
    loadImage: "Load Image",
    maskFace: "Blur Face",
    maskVoterVin: "Cover Voter Card",
    verifyLocation: "Check Location",
    categoryLegend: "What Happened at the Polling Unit?",
    languageLegend: "Language",
    notesLabel: "Observation Notes",
    notesPlaceholder:
      "Describe what you observed or tap Voice Dictation to speak…",
    voiceDictation: "Voice Dictation",
    stopMic: "Stop Mic",
    witnessLabel: "Second Observer Code (Optional)",
    submitBtn: "Lock & Send Observation",
    submittingBtn: "Securing & Sending Report…",
    demoGpsToggle: "Demo Mode: use simulated polling-unit location (for off-site testing — flagged as Demo GPS)",
    categories: {
      EC8A_Posted_Clean: "Form EC8A Result Posted",
      Logistics_Delay: "Material / Arrival Delay",
      BVAS_Technical_Issue: "BVAS Biometric Issue",
      Accessibility_Barrier: "Elderly / PWD Access Barrier",
      Crowd_Disruption: "Queue / Order Disruption",
    },
  },
  "Nigerian Pidgin": {
    recordHeading: "Record Wetin Happen for Polling Unit",
    recordSubheading:
      "Snap photo, hide people face automatically, prove say you dey polling unit without sharing your GPS.",
    preFlightBtn: "Check Phone First",
    liveCamera: "Open Camera",
    retakePhoto: "Snap Again",
    snapPhotoToMask: "Freeze Photo to Cover Face",
    loadImage: "Pick Photo",
    maskFace: "Cover Face",
    maskVoterVin: "Cover Voter Card",
    verifyLocation: "Check My Location",
    categoryLegend: "Wetin You Observe (Electoral Act 2022)",
    languageLegend: "Language Wey You Wan Use",
    notesLabel: "Talk or Type Wetin Happen",
    notesPlaceholder:
      "Type wetin you see for polling unit or press Mic button talk am…",
    voiceDictation: "Talk Inside Mic",
    stopMic: "Stop Mic",
    witnessLabel: "Another Observer Code (Optional)",
    submitBtn: "Lock & Send Report",
    submittingBtn: "Dey Lock Report & Run AI Check…",
    demoGpsToggle: "Demo Mode: test with polling-unit GPS (when you no dey site)",
    categories: {
      EC8A_Posted_Clean: "Dem Don Paste Form EC8A Result",
      Logistics_Delay: "Materials or Staff Come Late",
      BVAS_Technical_Issue: "BVAS Machine Get Issue",
      Accessibility_Barrier: "Elderly / Wheelchair Barrier",
      Crowd_Disruption: "Queue Wahala or Disruption",
    },
  },
  Hausa: {
    recordHeading: "Shigar da Rahoton Rumfar Zabe",
    recordSubheading:
      "Dauki hoto, rufe fuskokin mutane ta atomatik, ka tabbatar da wurin zabe ba tare da bayyana GPS ba.",
    preFlightBtn: "Gwajin Fara Aiki",
    liveCamera: "Bude Kyamara",
    retakePhoto: "Sake Daukar Hoto",
    snapPhotoToMask: "Dauki Hoto don Rufewa",
    loadImage: "Zabi Hoto",
    maskFace: "Rufe Fuska",
    maskVoterVin: "Rufe Lambar Katin Zabe",
    verifyLocation: "Tabbatar da Wuri",
    categoryLegend: "Rukunin Lamarin Zabe (Dokar Zabe 2022)",
    languageLegend: "Harshen Rahoto",
    notesLabel: "Bayanin Abin da Aka Gani",
    notesPlaceholder:
      "Rubuta abin da ka gani a rumfar zabe ko danna makirufo ka yi magana…",
    voiceDictation: "Yi Magana",
    stopMic: "Tsayar da Magana",
    witnessLabel: "Lambar Mai Sa Ido na Biyu (Na Zabi)",
    submitBtn: "Rufe kuma Aika Rahoto",
    submittingBtn: "Ana Tabbatar da Rahoto…",
    demoGpsToggle: "Yanayin Gwaji: yi amfani da GPS na rumfar zabe",
    categories: {
      EC8A_Posted_Clean: "An Lika Sakamakon Form EC8A",
      Logistics_Delay: "Jinkirin Kayan Aiki / Jami'ai",
      BVAS_Technical_Issue: "Matsalar Na'urar BVAS",
      Accessibility_Barrier: "Matsalar Masu Bukata ta Musamman",
      Crowd_Disruption: "Cunkoso ko Tashin Hankali",
    },
  },
  Yoruba: {
    recordHeading: "Fi Iroyin Ibudo Idibo Sile",
    recordSubheading:
      "Ya aworan, bo oju awon eniyan laifowoyi, ki o si fidi ibudo idibo mule laisi fifihan GPS re.",
    preFlightBtn: "Ayewo Ibẹrẹ",
    liveCamera: "Si Kamẹra",
    retakePhoto: "Tun Aworan Ya",
    snapPhotoToMask: "Mu Aworan lati Bo Oju",
    loadImage: "Gbe Aworan Wọle",
    maskFace: "Bo Oju",
    maskVoterVin: "Bo Kadi Idibo",
    verifyLocation: "Fidi Ibi Mule",
    categoryLegend: "Isọri Isele Idibo (Ofin Idibo 2022)",
    languageLegend: "Ede Iroyin",
    notesLabel: "Akọsilẹ Ohun Ti O Ri",
    notesPlaceholder:
      "Ko ohun ti o sele ni ibudo idibo tabi tẹ bọtini gbohungbohun…",
    voiceDictation: "Sọrọ Sinu Maiki",
    stopMic: "Da Maiki Duro",
    witnessLabel: "Koodu Oluwoye Keji (Aṣayan)",
    submitBtn: "Fi Iroyin Pamọ & Ranṣẹ",
    submittingBtn: "N ṣe Ayewo AI & Fidi Mule…",
    demoGpsToggle: "Ipo Idanwo: lo GPS ibudo idibo fun idanwo",
    categories: {
      EC8A_Posted_Clean: "Wọn Ti Lẹ Iwe Esi Form EC8A",
      Logistics_Delay: "Idaduro Ohun Elo / Oṣiṣẹ",
      BVAS_Technical_Issue: "Iṣoro Ẹrọ BVAS",
      Accessibility_Barrier: "Idena fun Agbalagba / Alabo Ara",
      Crowd_Disruption: "Rukerudo tabi Ija ni Ila",
    },
  },
  Igbo: {
    recordHeading: "Debanye Akuko Odu Ntuli Aka",
    recordSubheading:
      "See foto, kpuchie ihu ndi mmadu na-akpaghị aka, ma gosi na i no n'odu ntuli aka n'ebughi GPS gi.",
    preFlightBtn: "Nyocha Mmalite",
    liveCamera: "Mepee Igwefoto",
    retakePhoto: "See Foto Ozo",
    snapPhotoToMask: "Jide Foto Maka Mkpuchi",
    loadImage: "Tinye Foto",
    maskFace: "Kpuchie Ihu",
    maskVoterVin: "Kpuchie Kaadi Vootu",
    verifyLocation: "Kwenye Ebe I No",
    categoryLegend: "Nhaazi Ihe Mere (Iwu Ntuli Aka 2022)",
    languageLegend: "Asusu Akuko",
    notesLabel: "Ndetu Ihe I Huru",
    notesPlaceholder:
      "Dee ihe mere n'odu ntuli aka ma o bu pia maikrofon kwuo okwu…",
    voiceDictation: "Kwuo n'Olu",
    stopMic: "Kwusi Olu",
    witnessLabel: "Koodu Onye Nleba Anya Ozo (Nhọrọ)",
    submitBtn: "Mechie & Zipu Akuko",
    submittingBtn: "Na-enyocha AI & Mechie Akuko…",
    demoGpsToggle: "Onodu Nnwale: jiri GPS odu ntuli aka mee nnwale",
    categories: {
      EC8A_Posted_Clean: "Etinyere Akwukwo Nsonaazu EC8A",
      Logistics_Delay: "Ngbụ Oge Ngwa Oru / Ndi Oru",
      BVAS_Technical_Issue: "Nsogbu Igwe BVAS",
      Accessibility_Barrier: "Ihe Mgbochi Ndi Agadi / Nkwaru",
      Crowd_Disruption: "Ogba Aghara n'Ahiri",
    },
  },
};
