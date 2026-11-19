import { IncidentCategory, PollingUnit } from "@/types/zeroeye";

function makePu(
  id: string,
  code: string,
  name: string,
  ward: string,
  lga: string,
  state: string,
  zone: string,
  centerLat: number,
  centerLon: number,
  registeredVoters: number
): PollingUnit {
  const latCenterScaled = Math.round(centerLat * 1_000_000);
  const lonCenterScaled = Math.round(centerLon * 1_000_000);
  const halfSpan = 750; // ~150m × 150m geofence bounding box
  return {
    id,
    code,
    name,
    ward,
    lga,
    state,
    zone,
    latMinScaled: latCenterScaled - halfSpan,
    latMaxScaled: latCenterScaled + halfSpan,
    lonMinScaled: lonCenterScaled - halfSpan,
    lonMaxScaled: lonCenterScaled + halfSpan,
    centerLat,
    centerLon,
    registeredVoters,
  };
}

/**
 * Nationwide public geo-boundary dataset covering all 36 Nigerian States + FCT Abuja.
 * The first 6 canonical entries preserve exact coordinates for deterministic ZK circuit tests.
 */
export const PUBLIC_POLLING_UNITS: PollingUnit[] = [
  // --- Canonical 6 Geopolitical Zone Reference Units ---
  {
    id: "pu-lag-024",
    code: "LA/011/08/024",
    name: "Alausa Primary School Gate, PU 024",
    ward: "Ikeja Ward C",
    lga: "Ikeja",
    state: "Lagos",
    zone: "South-West",
    latMinScaled: 6595000,
    latMaxScaled: 6596500,
    lonMinScaled: 3341000,
    lonMaxScaled: 3342500,
    centerLat: 6.59575,
    centerLon: 3.34175,
    registeredVoters: 842,
  },
  {
    id: "pu-fct-011",
    code: "FC/001/04/011",
    name: "Wuse Zone 4 Secondary School, PU 011",
    ward: "Wuse Ward",
    lga: "Abuja Municipal (AMAC)",
    state: "FCT Abuja",
    zone: "North-Central",
    latMinScaled: 9066000,
    latMaxScaled: 9067500,
    lonMinScaled: 7468000,
    lonMaxScaled: 7469500,
    centerLat: 9.06675,
    centerLon: 7.46875,
    registeredVoters: 1120,
  },
  {
    id: "pu-kan-008",
    code: "KN/036/02/008",
    name: "Sabon Gari Market Square, PU 008",
    ward: "Sabon Gari East",
    lga: "Fagge",
    state: "Kano",
    zone: "North-West",
    latMinScaled: 12008000,
    latMaxScaled: 12009500,
    lonMinScaled: 8531000,
    lonMaxScaled: 8532500,
    centerLat: 12.00875,
    centerLon: 8.53175,
    registeredVoters: 965,
  },
  {
    id: "pu-riv-019",
    code: "RV/023/05/019",
    name: "Town Hall Field Borokiri, PU 019",
    ward: "Port Harcourt Township",
    lga: "Port Harcourt",
    state: "Rivers",
    zone: "South-South",
    latMinScaled: 4748000,
    latMaxScaled: 4749500,
    lonMinScaled: 7035000,
    lonMaxScaled: 7036500,
    centerLat: 4.74875,
    centerLon: 7.03575,
    registeredVoters: 790,
  },
  {
    id: "pu-ana-003",
    code: "AN/005/01/003",
    name: "Central School Amawbia, PU 003",
    ward: "Amawbia Ward I",
    lga: "Awka South",
    state: "Anambra",
    zone: "South-East",
    latMinScaled: 6204000,
    latMaxScaled: 6205500,
    lonMinScaled: 7061000,
    lonMaxScaled: 7062500,
    centerLat: 6.20475,
    centerLon: 7.06175,
    registeredVoters: 685,
  },
  {
    id: "pu-bor-014",
    code: "BO/021/07/014",
    name: "Shehu Laminu Way Civic Center, PU 014",
    ward: "Mairi Ward",
    lga: "Jere / Maiduguri",
    state: "Borno",
    zone: "North-East",
    latMinScaled: 11833000,
    latMaxScaled: 11834500,
    lonMinScaled: 13150000,
    lonMaxScaled: 13151500,
    centerLat: 11.83375,
    centerLon: 13.15075,
    registeredVoters: 730,
  },

  // --- Abia (South-East) ---
  makePu("pu-abi-001", "AB/016/03/001", "Umuahia Township Primary School, PU 001", "Umuahia Urban I", "Umuahia North", "Abia", "South-East", 5.5249, 7.4946, 810),
  makePu("pu-abi-012", "AB/002/05/012", "Ariaria Market Civic Hall, PU 012", "Ariaria Ward", "Aba North", "Abia", "South-East", 5.1066, 7.3667, 940),

  // --- Adamawa (North-East) ---
  makePu("pu-ada-004", "AD/021/02/004", "Jimeta Central Primary School, PU 004", "Doubeli Ward", "Yola North", "Adamawa", "North-East", 9.2795, 12.4582, 760),
  makePu("pu-ada-011", "AD/014/06/011", "Mubi Township Square, PU 011", "Kolere Ward", "Mubi North", "Adamawa", "North-East", 10.2686, 13.267, 680),

  // --- Akwa Ibom (South-South) ---
  makePu("pu-akw-007", "AK/030/04/007", "St. Patrick Primary School Uyo, PU 007", "Uyo Urban II", "Uyo", "Akwa Ibom", "South-South", 5.0377, 7.9128, 895),
  makePu("pu-akw-015", "AK/004/01/015", "Eket Town Hall Open Space, PU 015", "Central Ward I", "Eket", "Akwa Ibom", "South-South", 4.6423, 7.9244, 710),

  // --- Anambra (Additional) ---
  makePu("pu-ana-018", "AN/017/04/018", "Dennis Memorial Grammar School Gate, PU 018", "Inland Town I", "Onitsha North", "Anambra", "South-East", 6.1498, 6.7857, 1040),
  makePu("pu-ana-022", "AN/014/02/022", "Nnewi Civic Center Square, PU 022", "Otolo Ward II", "Nnewi North", "Anambra", "South-East", 6.0195, 6.9173, 825),

  // --- Bauchi (North-East) ---
  makePu("pu-bau-005", "BA/002/03/005", "Kobi Primary School Bauchi, PU 005", "Makama Sarkin Baki", "Bauchi", "Bauchi", "North-East", 10.3158, 9.8442, 870),
  makePu("pu-bau-016", "BA/013/01/016", "Azare Central Market Gate, PU 016", "Madangala Ward", "Katagum", "Bauchi", "North-East", 11.6748, 10.1907, 720),

  // --- Bayelsa (South-South) ---
  makePu("pu-bay-003", "BY/008/02/003", "Amarata Community School, PU 003", "Epie II Ward", "Yenagoa", "Bayelsa", "South-South", 4.9267, 6.2676, 780),
  makePu("pu-bay-009", "BY/005/04/009", "Ogbia Town Square, PU 009", "Ogbia Ward I", "Ogbia", "Bayelsa", "South-South", 4.6961, 6.3228, 640),

  // --- Benue (North-Central) ---
  makePu("pu-ben-006", "BN/014/05/006", "Wurukum Primary School Makurdi, PU 006", "Wailomayo Ward", "Makurdi", "Benue", "North-Central", 7.7322, 8.5391, 910),
  makePu("pu-ben-014", "BN/018/02/014", "Otukpo Town Hall Field, PU 014", "Otukpo Town Central", "Otukpo", "Benue", "North-Central", 7.1931, 8.133, 755),

  // --- Borno (Additional) ---
  makePu("pu-bor-021", "BO/019/03/021", "Yerwa Practising School, PU 021", "Shehuri North", "Maiduguri", "Borno", "North-East", 11.8469, 13.1571, 860),

  // --- Cross River (South-South) ---
  makePu("pu-crs-002", "CR/006/04/002", "Hope Waddell Training Ground, PU 002", "Ward 4 Calabar", "Calabar Municipal", "Cross River", "South-South", 4.9517, 8.322, 830),
  makePu("pu-crs-011", "CR/011/02/011", "Ikom Township Primary School, PU 011", "Ikom Urban I", "Ikom", "Cross River", "South-South", 5.9667, 8.7063, 690),

  // --- Delta (South-South) ---
  makePu("pu-del-004", "DT/015/01/004", "St. Patrick's College Gate Asaba, PU 004", "Cable Point Ward", "Oshimili South", "Delta", "South-South", 6.1982, 6.7318, 920),
  makePu("pu-del-019", "DT/024/06/019", "Hussey College Field Warri, PU 019", "GRA Ward Warri", "Warri South", "Delta", "South-South", 5.5167, 5.75, 1010),

  // --- Ebonyi (South-East) ---
  makePu("pu-ebo-005", "EB/001/03/005", "Presco Campus Junction Square, PU 005", "Azuiyiokwu Ward", "Abakaliki", "Ebonyi", "South-East", 6.3249, 8.1137, 745),
  makePu("pu-ebo-013", "EB/002/02/013", "Afikpo Government Secondary School, PU 013", "Ohaisu Ward", "Afikpo North", "Ebonyi", "South-East", 5.8926, 7.9353, 665),

  // --- Edo (South-South) ---
  makePu("pu-edo-008", "ED/012/05/008", "Oba Market Civic Square, PU 008", "New Benin I", "Oredo", "Edo", "South-South", 6.335, 5.6037, 980),
  makePu("pu-edo-017", "ED/005/03/017", "Ekpoma Central Primary School, PU 017", "Eguare Ward", "Esan West", "Edo", "South-South", 6.743, 6.1403, 730),

  // --- Ekiti (South-West) ---
  makePu("pu-eki-003", "EK/001/02/003", "Fajuyi Memorial Park Square, PU 003", "Okesa Ward", "Ado-Ekiti", "Ekiti", "South-West", 7.6233, 5.2209, 815),
  makePu("pu-eki-010", "EK/009/04/010", "Ikole Town Hall Open Space, PU 010", "Ikole West", "Ikole", "Ekiti", "South-West", 7.7915, 5.5086, 650),

  // --- Enugu (South-East) ---
  makePu("pu-enu-006", "EN/004/03/006", "New Haven Primary School, PU 006", "New Haven Ward", "Enugu North", "Enugu", "South-East", 6.4584, 7.5464, 960),
  makePu("pu-enu-014", "EN/013/01/014", "Nsukka Township Stadium Gate, PU 014", "Nkpunanor Ward", "Nsukka", "Enugu", "South-East", 6.8567, 7.3958, 840),

  // --- FCT Abuja (Additional) ---
  makePu("pu-fct-018", "FC/001/06/018", "Garki Area 10 Primary School, PU 018", "Garki Ward", "Abuja Municipal (AMAC)", "FCT Abuja", "North-Central", 9.0372, 7.4913, 1080),
  makePu("pu-fct-025", "FC/002/02/025", "Bwari Central Primary School, PU 025", "Bwari Central", "Bwari", "FCT Abuja", "North-Central", 9.2869, 7.3792, 890),

  // --- Gombe (North-East) ---
  makePu("pu-gom-004", "GM/005/03/004", "Pantami Primary School Gombe, PU 004", "Pantami Ward", "Gombe", "Gombe", "North-East", 10.2897, 11.1673, 790),
  makePu("pu-gom-012", "GM/002/01/012", "Billiri Town Square, PU 012", "Billiri North", "Billiri", "Gombe", "North-East", 9.8655, 11.2262, 670),

  // --- Imo (South-East) ---
  makePu("pu-imo-007", "IM/023/04/007", "World Bank Housing Primary School, PU 007", "New Owerri I", "Owerri Municipal", "Imo", "South-East", 5.4836, 7.0333, 935),
  makePu("pu-imo-015", "IM/021/02/015", "Orlu Township Civic Square, PU 015", "Orlu Urban", "Orlu", "Imo", "South-East", 5.7956, 7.0351, 770),

  // --- Jigawa (North-West) ---
  makePu("pu-jig-003", "JG/006/02/003", "Dutse Model Primary School, PU 003", "Limawa Ward", "Dutse", "Jigawa", "North-West", 11.7562, 9.3389, 740),
  makePu("pu-jig-011", "JG/011/05/011", "Hadejia Emir Palace Square, PU 011", "Atafi Ward", "Hadejia", "Jigawa", "North-West", 12.4535, 10.0412, 695),

  // --- Kaduna (North-West) ---
  makePu("pu-kad-005", "KD/010/03/005", "Ungwan Rimi Primary School, PU 005", "Ungwan Rimi Ward", "Kaduna North", "Kaduna", "North-West", 10.5264, 7.4388, 1020),
  makePu("pu-kad-016", "KD/023/04/016", "Samaru Primary School Zaria, PU 016", "Samaru Ward", "Sabon Gari", "Kaduna", "North-West", 11.1586, 7.6512, 950),
  makePu("pu-kad-021", "KD/011/02/021", "Barnawa Community Hall, PU 021", "Barnawa Ward", "Kaduna South", "Kaduna", "North-West", 10.4781, 7.4275, 880),

  // --- Kano (Additional) ---
  makePu("pu-kan-019", "KN/028/05/019", "Nassarawa GRA Primary School, PU 019", "Gama Ward", "Nassarawa", "Kano", "North-West", 11.9964, 8.5567, 1050),
  makePu("pu-kan-027", "KN/039/03/027", "Tarauni Market Open Square, PU 027", "Tarauni Ward", "Tarauni", "Kano", "North-West", 11.9698, 8.5453, 915),

  // --- Katsina (North-West) ---
  makePu("pu-kat-004", "KT/020/02/004", "Kofar Marusa Primary School, PU 004", "Wakilin Gabas I", "Katsina", "Katsina", "North-West", 12.9908, 7.6018, 860),
  makePu("pu-kat-013", "KT/012/03/013", "Funtua Central Primary School, PU 013", "Sabon Gari Funtua", "Funtua", "Katsina", "North-West", 11.5235, 7.3117, 790),

  // --- Kebbi (North-West) ---
  makePu("pu-keb-002", "KB/005/01/002", "Birnin Kebbi Central School, PU 002", "Nassarawa I", "Birnin Kebbi", "Kebbi", "North-West", 12.4539, 4.1975, 765),
  makePu("pu-keb-009", "KB/002/04/009", "Argungu Township Square, PU 009", "Kokani South", "Argungu", "Kebbi", "North-West", 12.7448, 4.5251, 680),

  // --- Kogi (North-Central) ---
  makePu("pu-kog-006", "KG/012/03/006", "Crowther Memorial Primary School, PU 006", "Ward A Lokoja", "Lokoja", "Kogi", "North-Central", 7.8023, 6.7333, 845),
  makePu("pu-kog-014", "KG/017/02/014", "Okene Central Civic Hall, PU 014", "Bariki Ward", "Okene", "Kogi", "North-Central", 7.5512, 6.2359, 775),

  // --- Kwara (North-Central) ---
  makePu("pu-kwa-005", "KW/008/04/005", "Tanko Primary School Ilorin, PU 005", "Adewole Ward", "Ilorin West", "Kwara", "North-Central", 8.4966, 4.5421, 910),
  makePu("pu-kwa-012", "KW/013/01/012", "Offa Grammar School Gate, PU 012", "Shawo Central", "Offa", "Kwara", "North-Central", 8.1491, 4.7208, 740),

  // --- Lagos (Additional) ---
  makePu("pu-lag-031", "LA/011/08/031", "Alausa Secretariat Annex Field, PU 031", "Ikeja Ward C", "Ikeja", "Lagos", "South-West", 6.5972, 3.3431, 795),
  makePu("pu-lag-042", "LA/008/03/042", "Admiralty Way Civic Plaza Lekki, PU 042", "Lekki Phase I", "Eti-Osa", "Lagos", "South-West", 6.4474, 3.4723, 1180),
  makePu("pu-lag-055", "LA/019/05/055", "National Stadium Gate Surulere, PU 055", "Shitta / Ogunlana", "Surulere", "Lagos", "South-West", 6.4972, 3.3646, 1060),

  // --- Nasarawa (North-Central) ---
  makePu("pu-nas-003", "NS/008/02/003", "Lafia East Primary School, PU 003", "Ciroma Ward", "Lafia", "Nasarawa", "North-Central", 8.4939, 8.5153, 810),
  makePu("pu-nas-010", "NS/006/04/010", "Keffi Township Square, PU 010", "Angwan Iya", "Keffi", "Nasarawa", "North-Central", 8.8486, 7.8735, 760),

  // --- Niger (North-Central) ---
  makePu("pu-nig-004", "NG/006/03/004", "IBB Primary School Minna, PU 004", "Minna Central", "Chanchaga", "Niger", "North-Central", 9.6139, 6.5569, 890),
  makePu("pu-nig-015", "NG/023/02/015", "Suleja Field Base Primary School, PU 015", "Bagama A", "Suleja", "Niger", "North-Central", 9.1806, 7.1794, 930),

  // --- Ogun (South-West) ---
  makePu("pu-ogu-006", "OG/002/04/006", "Ibara Housing Primary School, PU 006", "Ibara Ward", "Abeokuta South", "Ogun", "South-West", 7.1475, 3.3619, 875),
  makePu("pu-ogu-017", "OG/001/03/017", "Ota Town Hall Square, PU 017", "Ota I Ward", "Ado-Odo/Ota", "Ogun", "South-West", 6.6887, 3.232, 1020),

  // --- Ondo (South-West) ---
  makePu("pu-ond-005", "OD/004/02/005", "St. James Caring Heart Mega School, PU 005", "Oda Ward", "Akure South", "Ondo", "South-West", 7.2571, 5.2058, 860),
  makePu("pu-ond-014", "OD/015/03/014", "Ondo Boys High School Gate, PU 014", "Ward 4 Ondo", "Ondo West", "Ondo", "South-West", 7.0932, 4.8353, 780),

  // --- Osun (South-West) ---
  makePu("pu-osu-004", "OS/028/03/004", "Ataoja School of Science Gate, PU 004", "Oke-Fia Ward", "Osogbo", "Osun", "South-West", 7.7827, 4.5418, 840),
  makePu("pu-osu-013", "OS/013/02/013", "Enuwa Square Ile-Ife, PU 013", "Ilare Ward I", "Ife Central", "Osun", "South-West", 7.4824, 4.5603, 795),

  // --- Oyo (South-West) ---
  makePu("pu-oyo-007", "OY/007/05/007", "Bodija International Market Square, PU 007", "Ward 10 Bodija", "Ibadan North", "Oyo", "South-West", 7.4239, 3.9141, 1090),
  makePu("pu-oyo-018", "OY/024/02/018", "Ogbomoso Grammar School Field, PU 018", "Aaje / Ogunbado", "Ogbomoso North", "Oyo", "South-West", 8.1337, 4.2436, 830),

  // --- Plateau (North-Central) ---
  makePu("pu-pla-005", "PL/006/03/005", "Township Primary School Jos, PU 005", "Jenta Adamu", "Jos North", "Plateau", "North-Central", 9.9179, 8.8965, 960),
  makePu("pu-pla-012", "PL/007/02/012", "Bukuru Central Primary School, PU 012", "Bukuru Ward", "Jos South", "Plateau", "North-Central", 9.7939, 8.864, 880),

  // --- Rivers (Additional) ---
  makePu("pu-riv-026", "RV/015/04/026", "Rumuokoro Community Secondary School, PU 026", "Rumuokoro Ward", "Obio/Akpor", "Rivers", "South-South", 4.8673, 6.9994, 1140),

  // --- Sokoto (North-West) ---
  makePu("pu-sok-003", "SO/016/02/003", "Sultan Abubakar College Gate, PU 003", "Magajin Gari A", "Sokoto North", "Sokoto", "North-West", 13.0622, 5.2339, 845),
  makePu("pu-sok-011", "SO/017/04/011", "Arkilla Federal Low-Cost School, PU 011", "Gagi Ward", "Sokoto South", "Sokoto", "North-West", 13.0059, 5.2476, 780),

  // --- Taraba (North-East) ---
  makePu("pu-tar-004", "TR/006/03/004", "Mohammed Nya Primary School Jalingo, PU 004", "Sintali Ward", "Jalingo", "Taraba", "North-East", 8.8932, 11.3596, 790),
  makePu("pu-tar-010", "TR/014/02/010", "Wukari Central Primary School, PU 010", "Puje Ward", "Wukari", "Taraba", "North-East", 7.8714, 9.7779, 710),

  // --- Yobe (North-East) ---
  makePu("pu-yob-002", "YB/003/01/002", "Central Primary School Damaturu, PU 002", "Nayinawa Ward", "Damaturu", "Yobe", "North-East", 11.747, 11.9608, 750),
  makePu("pu-yob-009", "YB/014/03/009", "Potiskum Model Primary School, PU 009", "Bolewa A", "Potiskum", "Yobe", "North-East", 11.7139, 11.0811, 820),

  // --- Zamfara (North-West) ---
  makePu("pu-zam-003", "ZF/006/02/003", "Sambo Secondary School Gusau, PU 003", "Tudun Wada Gusau", "Gusau", "Zamfara", "North-West", 12.1628, 6.6614, 835),
  makePu("pu-zam-011", "ZF/008/01/011", "Kaura Namoda Central School, PU 011", "Sarkin Mafara", "Kaura Namoda", "Zamfara", "North-West", 12.5898, 6.5865, 705),
];

export const NIGERIAN_STATES: string[] = Array.from(
  new Set(PUBLIC_POLLING_UNITS.map((pu) => pu.state))
).sort((a, b) => a.localeCompare(b));

export function getLgasForState(state: string): string[] {
  return Array.from(
    new Set(
      PUBLIC_POLLING_UNITS.filter((pu) => pu.state === state).map((pu) => pu.lga)
    )
  ).sort((a, b) => a.localeCompare(b));
}

export function filterPollingUnits(params: {
  state?: string;
  lga?: string;
  query?: string;
}): PollingUnit[] {
  const q = (params.query ?? "").trim().toLowerCase();
  return PUBLIC_POLLING_UNITS.filter((pu) => {
    if (params.state && params.state !== "ALL" && pu.state !== params.state) {
      return false;
    }
    if (params.lga && params.lga !== "ALL" && pu.lga !== params.lga) {
      return false;
    }
    if (q) {
      return (
        pu.code.toLowerCase().includes(q) ||
        pu.name.toLowerCase().includes(q) ||
        pu.ward.toLowerCase().includes(q) ||
        pu.lga.toLowerCase().includes(q) ||
        pu.state.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export interface NearestPollingUnitMatch {
  pollingUnit: PollingUnit;
  distanceMeters: number;
  isInside: boolean;
}

export function findNearestPollingUnits(
  lat: number,
  lon: number,
  limit = 3
): NearestPollingUnitMatch[] {
  return PUBLIC_POLLING_UNITS.map((pu) => {
    const binding = checkHardwareGpsBinding(lat, lon, pu);
    return {
      pollingUnit: pu,
      distanceMeters: binding.distanceMeters,
      isInside: binding.isInside,
    };
  })
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

export function calculateGpsDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in metres
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

export function checkHardwareGpsBinding(
  lat: number,
  lon: number,
  pu: PollingUnit
): {
  isInside: boolean;
  distanceMeters: number;
  latScaled: number;
  lonScaled: number;
} {
  const normLat = lat < 0 ? lat + 90 : lat;
  const normLon = lon < 0 ? lon + 180 : lon;
  const latScaled = Math.round(normLat * 1_000_000);
  const lonScaled = Math.round(normLon * 1_000_000);

  const isInside =
    latScaled >= pu.latMinScaled &&
    latScaled <= pu.latMaxScaled &&
    lonScaled >= pu.lonMinScaled &&
    lonScaled <= pu.lonMaxScaled;

  const distanceMeters = calculateGpsDistanceMeters(lat, lon, pu.centerLat, pu.centerLon);

  return { isInside, distanceMeters, latScaled, lonScaled };
}

/**
 * @deprecated Avoid generating synthetic always-passing polling units from GPS.
 * Observers must bind genuine GPS coordinates to registered polling unit bounds.
 */
export function createPollingUnitFromHardwareGps(
  lat: number,
  lon: number
): PollingUnit {
  // Normalize coordinates if negative so unsigned 64-bit Circom comparators work globally
  const normLat = lat < 0 ? lat + 90 : lat;
  const normLon = lon < 0 ? lon + 180 : lon;
  const centerLatScaled = Math.round(normLat * 1_000_000);
  const centerLonScaled = Math.round(normLon * 1_000_000);
  const halfSpan = 750; // ~150m x 150m Polling Unit geofence

  return {
    id: "pu-live-gps",
    code: "GPS/LIVE/GEOFENCE",
    name: "Hardware GNSS Geofence Sector (150m × 150m)",
    ward: "Live Satellite Fix",
    lga: "Hardware GNSS Receiver",
    state: "Active Field Sector",
    zone: "Hardware Lock",
    latMinScaled: Math.max(0, centerLatScaled - halfSpan),
    latMaxScaled: centerLatScaled + halfSpan,
    lonMinScaled: Math.max(0, centerLonScaled - halfSpan),
    lonMaxScaled: centerLonScaled + halfSpan,
    centerLat: normLat,
    centerLon: normLon,
    registeredVoters: 850,
  };
}

export const ELECTORAL_ACT_TAXONOMY: Record<
  IncidentCategory,
  {
    code: string;
    shortTitle: string;
    observationalLabel: string;
    electoralActSection: string;
    severityWeight: number;
    description: string;
  }
> = {
  EC8A_Posted_Clean: {
    code: "EA-60-4",
    shortTitle: "Form EC8A Result Posted",
    observationalLabel: "Statement of Result (Form EC8A) Publicly Displayed at PU",
    electoralActSection: "Electoral Act 2022 § 60(4)–(5)",
    severityWeight: 1,
    description:
      "Presiding Officer signed, stamped, and publicly posted Form EC8A at the polling unit prior to ward collation.",
  },
  Logistics_Delay: {
    code: "EA-41-1",
    shortTitle: "Material / Arrival Delay",
    observationalLabel: "Procedural Arrival Delay Reported (Observation Only)",
    electoralActSection: "Electoral Act 2022 § 41(1)",
    severityWeight: 2,
    description:
      "Officials or sensitive election materials arrived after the scheduled 8:30 AM commencement window.",
  },
  BVAS_Technical_Issue: {
    code: "EA-47-2",
    shortTitle: "BVAS Biometric Anomaly",
    observationalLabel: "Biometric Accreditation Device Technical Anomaly Flagged",
    electoralActSection: "Electoral Act 2022 § 47(2)–(3)",
    severityWeight: 3,
    description:
      "Observed difficulty with fingerprint or facial biometric verification on the Bimodal Voter Accreditation System (BVAS).",
  },
  Accessibility_Barrier: {
    code: "EA-54-1",
    shortTitle: "PWD Accessibility Barrier",
    observationalLabel: "PWD / Elderly Voter Accessibility Barrier Observed",
    electoralActSection: "Electoral Act 2022 § 54(1)–(2)",
    severityWeight: 2,
    description:
      "Absence of step-free access, Braille ballot guide, or assistive materials for Persons with Disabilities.",
  },
  Crowd_Disruption: {
    code: "EA-126-1",
    shortTitle: "Queue / Order Disruption",
    observationalLabel: "Polling Environment Queue / Orderliness Disruption Flagged",
    electoralActSection: "Electoral Act 2022 § 126(1)",
    severityWeight: 4,
    description:
      "Elevated crowd agitation or physical obstruction requiring non-partisan situation room escalation.",
  },
};
