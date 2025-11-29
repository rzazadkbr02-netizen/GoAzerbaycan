// data.js - holds app state and static pools

export const STATE = {
  // start with no name so greeting remains generic until profile created
  user: { name: "", energy: 75, style: null, age: null, budget: null },
  mood: null,
  profile: { history: [20,40,60,75,50] },
  suggestions: [],
  friends: [
    {name:"Ayan", points:320},
    {name:"Rauf", points:280},
    {name:"Səid", points:240}
  ],
  badges: [],
  currentRoute: [],
  // internal in-app log for silent notifications/messages (no UI alerts)
  logs: [],

  // NEW: guides list for Guides view and selection
  guides: [
    { id: 'g1', name: 'Elvin Məmmədov', exp_years: 5, specialty: 'Dağ və təbiət turları', languages: ['Azərbaycan','İngilis','Rus'], rating: 4.8,
      bio: 'Elvin - dağ və ekoturizm üzrə sertifikatlı bələdçidir. 5 ildən artıq təcrübəsi ilə marşrut planlaşdırma, təhlükəsizlik yoxlamaları və yerli icmalarla əməkdaşlıq edir. Xüsusi maraq sahələri: quş müşahidəsi, bitki örtüyü və gecə-gəzintilər. Təklif edir: fərdi və qrup marşrutları, avadanlıq məsləhətləri və SOS təhlükəsizlik yoxlamaları.',
      contact: { phone: '+994501234567', email: 'elvin@example.az' }
    },
    { id: 'g2', name: 'Aysun Əliyeva', exp_years: 3, specialty: 'Şəhər və tarixi məkanlar', languages: ['Azərbaycan','Rus'], rating: 4.7,
      bio: 'Aysun şəhərin tarixi memarlığı və mədəni irsi üzrə təcrübəlidir. 3 il ərzində muzey və arxeoloji obyektlərdə bələdçilik edib; yürüşlü şəhər turları, arxitektura xronologiyası izahatı və yerli kulinariya tövsiyələri verir. Uşaqlı ailələr və yaşlı ziyarətçilər üçün uyğunlaşdırılmış turlar planlayır.',
      contact: { phone: '+994501112233', email: 'aysun@example.az' }
    },
    { id: 'g3', name: 'Murad Hüseynli', exp_years: 7, specialty: 'Macəra və ekstremal hiking', languages: ['Azərbaycan','İngilis','Türk'], rating: 4.9,
      bio: 'Murad – ekstremal yürüş və macəra fəaliyyətlərində ixtisaslaşmış bələdçidir. 7 illik təcrübəsi ilə çətin marşrutların təhlükəsizliyini təmin edir, texniki avadanlıq seçimində kömək edir və riziko qiymətləndirmələri aparır. Xidmətlərə zipline, gecə marşrutu, və çətin trek paketləri daxildir.',
      contact: { phone: '+994509998877', email: 'murad@example.az' }
    },
    { id: 'g4', name: 'Ləman Quliyeva', exp_years: 4, specialty: 'Mədəniyyət və muzey turları', languages: ['Azərbaycan','İngilis'], rating: 4.6,
      bio: 'Ləman mədəni məkanlar, qalereyalar və muzeylər üzrə təlimli bələdçidir. 4 il ərzində sərgilərin kurasiya və izahını həyata keçirib, audio-bələdçi və təhsil proqramları üçün məzmun hazırlayıb. Turlarında yerli sənətkarlarla görüş və atelye ziyarətləri təşkil edə bilir.',
      contact: { phone: '+994505556677', email: 'leman@example.az' }
    }
  ]
};

// global pools used by the suggestion generator
export const GLOBAL_POOLS = {
  calm:[
    {title:'Qobustan Zirvəsi', cat:'Təbiət', desc:'Dağ mənzərəsi və gəzinti yolları.', info:'Yüngül 2–3 saatlıq yürüş; panoramik baxış nöqtəsi.', cost: 60},
    {title:'Yaşıl Qartal Zirvəsi', cat:'Təbiət', desc:'Təbiət və su səsləri ilə rahatlama.', info:'Qısa piyada yol; yaxşı foto fürsətləri.', cost: 70},
    {title:'Şamaxı Zirvəsi', cat:'Piknik', desc:'Geniş çəmənliklər və piknik məkanları.', info:'Ailə üçün uyğundur; piknik sahələri mövcuddur.', cost: 55},
    {title:'Köhnə Zirvə', cat:'Kafe', desc:'Kafe və kitab köşələri.', info:'Kafelər və oxu guşələri; sakit vaxtlarda ziyarət edin.', cost: 50}
  ],
  excited:[
    {title:'Qala Döyüş Tarixi', cat:'Həyəcan verici', desc:'Tarixi döyüş yerləri və interaktiv tapşırıqlar.', info:'Interaktiv eksponatlar və canlı bələdçilər.', cost: 90},
    {title:'Macəra Parkı', cat:'Həyəcan verici', desc:'Zipline və sınaq yolları.', info:'Fiziki çətinlik; bilet və təhlükəsizlik şərti.', cost: 120},
    {title:'Karting Pisti', cat:'Həyəcan verici', desc:'Sürət həvəskarları üçün.', info:'Rezervasiya məsləhətlidir; yaş məhdudiyyəti ola bilər.', cost: 85},
    {title:'Gecə Yarımmarafonu', cat:'Həyəcan verici', desc:'Aktiv tədbirlər və canlı musiqi.', info:'Axşam tədbiri; bilet və vaxt cədvəlinə baxın.', cost: 65}
  ],
  // special pre-built Moscow New Year package (display price and hotel info prominently)
  excited_special:[
    {
      title: 'Moskva — Yeni il Tur (4 gecə / 5 gün)',
      cat: 'Həyəcan verici',
      desc: 'Yeni ili Moskvada qarşılamaq — şəhərin işıqları və bayram ab-havası ilə. Paket: 4 gecə / 5 gün, Lemar Hotel 3* və Andreevskij Hotel 3* variantları.',
      info: 'Lemar Hotel 3* — 1120 AZN; Andreevskij Hotel 3* — (sualınız üzrə fərqli variantlar). Qiymət paket üzrə göstərilir.',
      cost: 1120,
      meta: { nights: 4, days: 5, hotels: ['Lemar Hotel 3* - 1120 AZN','Andreevskij Hotel 3* - sorğu ilə'] }
    }
  ],
  thoughtful:[
    {title:'Milli Tarix Muzeyi', cat:'Düşündürcü', desc:'Sənət və heykəltəraşlıq sərgiləri.', info:'Eksponatlar üzrə 1–2 saatlıq gəzinti.', cost: 50},
    {title:'Memarlıq Turu', cat:'Düşündürcü', desc:'Tarixi binaların izləri və hekayələri.', info:'Bələdçi ilə gedən turlar məsləhətlidir.', cost: 70},
    {title:'Filosofiya Kafesi', cat:'Düşündürcü', desc:'Diskussiya və kitab müzakirələri.', info:'Kiçik diskussiya qrupları və tədbirlər.', cost: 55},
    {title:'Müasir İncəsənət Qalereyası', cat:'Düşündürcü', desc:'Eksperimental sərgilər və izahatlar.', info:'Qısa audio bələdçi ilə daha faydalı.', cost: 60}
  ]
};

// helper to find category by place title across global pools
export function getCategoryForPlace(title){
  if(!title) return null;
  for(const key of Object.keys(GLOBAL_POOLS)){
    const found = GLOBAL_POOLS[key].find(p=>p.title === title);
    if(found) return found.cat;
  }
  return null;
}