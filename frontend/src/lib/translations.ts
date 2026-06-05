export type Lang = "en" | "hi";

// All translatable strings: key → { en, hi }
export const translations: Record<string, Record<Lang, string>> = {
  // ── Navbar ────────────────────────────────────────────────────────────────
  "nav.features":    { en: "Features",             hi: "सुविधाएँ" },
  "nav.howItWorks":  { en: "How It Works",          hi: "यह कैसे काम करता है" },
  "nav.dataSources": { en: "Data Sources",           hi: "डेटा स्रोत" },
  "nav.pricing":     { en: "Pricing",               hi: "मूल्य निर्धारण" },
  "nav.startFree":   { en: "Start Free Analysis",   hi: "मुफ़्त विश्लेषण शुरू करें" },

  // ── Language toggle ────────────────────────────────────────────────────────
  "lang.en": { en: "EN", hi: "EN" },
  "lang.hi": { en: "HI", hi: "HI" },

  // ── Hero ──────────────────────────────────────────────────────────────────
  "hero.eyebrow":       { en: "Agricultural Intelligence Platform",  hi: "कृषि बुद्धिमत्ता प्लेटफ़ॉर्म" },
  "hero.titleMain":     { en: "5 Data Sources. 1 Intelligence Platform.", hi: "5 डेटा स्रोत। 1 बुद्धिमत्ता प्लेटफ़ॉर्म।" },
  "hero.titleEm":       { en: "Zero Guesswork.",  hi: "शून्य अनुमान।" },
  "hero.sub":           { en: "FieldMind fuses satellite imagery, weather, soil, crop calendars, and market data into actionable intelligence for every acre of Indian farmland.", hi: "FieldMind उपग्रह चित्र, मौसम, मिट्टी, फसल कैलेंडर और बाज़ार डेटा को भारतीय खेत की हर एकड़ के लिए उपयोगी जानकारी में बदलता है।" },
  "hero.analyzeCta":    { en: "Analyze Your Field",  hi: "अपने खेत का विश्लेषण करें" },
  "hero.watchDemo":     { en: "Watch Demo",           hi: "डेमो देखें" },
  "hero.statFarmPlots": { en: "Farm Plots",           hi: "खेत के भूखंड" },
  "hero.statDataSources":{ en: "Data Sources",        hi: "डेटा स्रोत" },
  "hero.statSpectral":  { en: "Spectral Indices",     hi: "स्पेक्ट्रल सूचकांक" },
  "hero.statAnalysis":  { en: "Analysis Time",        hi: "विश्लेषण समय" },
  "hero.statCert":      { en: "Per Certificate",      hi: "प्रति प्रमाण पत्र" },

  // ── Features ──────────────────────────────────────────────────────────────
  "features.label":  { en: "Capabilities",              hi: "क्षमताएँ" },
  "features.title1": { en: "From Raw Data",              hi: "कच्चे डेटा से" },
  "features.title2": { en: "to Action Plans",            hi: "कार्य योजनाओं तक" },
  "features.desc":   { en: "Each analysis runs through a multi-stage pipeline that transforms five data streams into decisions you can act on today.", hi: "प्रत्येक विश्लेषण एक बहु-चरण पाइपलाइन से गुज़रता है जो पाँच डेटा स्ट्रीम को उन निर्णयों में बदलता है जिन पर आप आज काम कर सकते हैं।" },

  "features.f1.name": { en: "NDVI Heatmaps & 8 Spectral Indices",         hi: "NDVI हीटमैप और 8 स्पेक्ट्रल सूचकांक" },
  "features.f1.desc": { en: "Visualize field health through NDVI, NDWI, NDRE, EVI, SAVI, Moisture Index, BSI, and NBR. Each index rendered as a geo-referenced heatmap overlay with zone-level breakdowns.", hi: "NDVI, NDWI, NDRE, EVI, SAVI, नमी सूचकांक, BSI और NBR के माध्यम से खेत की सेहत देखें। प्रत्येक सूचकांक ज़ोन-स्तरीय विवरण के साथ जियो-संदर्भित हीटमैप ओवरले के रूप में प्रस्तुत।" },

  "features.f2.name": { en: "AI Crop Classification & Growth Stage",       hi: "AI फसल वर्गीकरण और विकास चरण" },
  "features.f2.desc": { en: "Machine learning models identify the crop type from spectral signatures and determine the current growth stage, from germination through harvest readiness.", hi: "मशीन लर्निंग मॉडल स्पेक्ट्रल हस्ताक्षरों से फसल प्रकार की पहचान करते हैं और अंकुरण से कटाई तक वर्तमान विकास चरण निर्धारित करते हैं।" },

  "features.f3.name": { en: "Yield Forecasting & Revenue Estimation",      hi: "उपज पूर्वानुमान और राजस्व अनुमान" },
  "features.f3.desc": { en: "A 5-factor prediction model combines vegetation health, weather trajectory, soil capacity, growth stage, and historical benchmarks to estimate yield and market revenue.", hi: "5-कारक पूर्वानुमान मॉडल वनस्पति स्वास्थ्य, मौसम प्रक्षेपवक्र, मिट्टी क्षमता, विकास चरण और ऐतिहासिक बेंचमार्क को मिलाकर उपज और बाज़ार राजस्व का अनुमान लगाता है।" },

  "features.f4.name": { en: "Stress Detection & Priority Action Plans",    hi: "तनाव पहचान और प्राथमिकता कार्य योजनाएँ" },
  "features.f4.desc": { en: "Multi-signal stress detection cross-references spectral anomalies, weather extremes, and soil deficiencies to generate prioritized, field-specific intervention plans.", hi: "बहु-संकेत तनाव पहचान स्पेक्ट्रल विसंगतियों, मौसम चरम सीमाओं और मिट्टी की कमियों को क्रॉस-रेफरेंस करके प्राथमिकता वाली, खेत-विशिष्ट हस्तक्षेप योजनाएँ तैयार करती है।" },

  "features.f5.name": { en: "Bilingual AI Narrative (EN/HI)",              hi: "द्विभाषी AI वर्णन (अंग्रेज़ी/हिंदी)" },
  "features.f5.desc": { en: "Gemini 3 Pro synthesizes all analysis results into a plain-language field report in English and Hindi, written for the farmer, not the data scientist.", hi: "Gemini 3 Pro सभी विश्लेषण परिणामों को अंग्रेज़ी और हिंदी में सरल भाषा की खेत रिपोर्ट में संश्लेषित करता है, जो किसान के लिए लिखी गई है।" },

  "features.f6.name": { en: "Blockchain FieldCert (NFT on Ethereum)",      hi: "ब्लॉकचेन FieldCert (Ethereum पर NFT)" },
  "features.f6.desc": { en: "Mint an ERC-721 NFT that cryptographically certifies your field's health status, analysis timestamp, and data provenance. Use it for credit scoring and supply chain trust.", hi: "एक ERC-721 NFT मिंट करें जो आपके खेत की स्वास्थ्य स्थिति, विश्लेषण टाइमस्टैम्प और डेटा प्रमाणिकता को क्रिप्टोग्राफ़िक रूप से प्रमाणित करता है। क्रेडिट स्कोरिंग और आपूर्ति श्रृंखला विश्वास के लिए उपयोग करें।" },

  // ── How It Works ──────────────────────────────────────────────────────────
  "how.label":  { en: "Process",                                    hi: "प्रक्रिया" },
  "how.title1": { en: "Six Steps from Field",                       hi: "खेत से बुद्धिमत्ता तक" },
  "how.title2": { en: "to Intelligence",                            hi: "छह चरण" },
  "how.desc":   { en: "Draw a boundary. Get a full analysis. The entire pipeline runs in under two minutes.", hi: "एक सीमा खींचें। पूर्ण विश्लेषण प्राप्त करें। पूरी पाइपलाइन दो मिनट से कम में चलती है।" },

  // ── Process Flow steps ────────────────────────────────────────────────────
  "step.1.title": { en: "Draw your field boundary",         hi: "अपनी खेत की सीमा खींचें" },
  "step.1.desc":  { en: "Drop a pin or trace your field on the map. Works with coordinates or manual drawing.", hi: "पिन लगाएँ या नक्शे पर अपने खेत का पता लगाएँ। निर्देशांक या मैनुअल ड्रॉइंग के साथ काम करता है।" },
  "step.2.title": { en: "Five data pipelines fire",         hi: "पाँच डेटा पाइपलाइन सक्रिय" },
  "step.2.desc":  { en: "Satellite, weather, soil, crop, and market data are fetched simultaneously for your coordinates.", hi: "उपग्रह, मौसम, मिट्टी, फसल और बाज़ार डेटा आपके निर्देशांकों के लिए एक साथ प्राप्त किए जाते हैं।" },
  "step.3.title": { en: "ML classifies your crop",          hi: "ML आपकी फसल वर्गीकृत करता है" },
  "step.3.desc":  { en: "Models identify crop type and current growth stage from multi-band spectral signatures.", hi: "मॉडल मल्टी-बैंड स्पेक्ट्रल हस्ताक्षरों से फसल प्रकार और वर्तमान विकास चरण की पहचान करते हैं।" },
  "step.4.title": { en: "AI generates health scores",       hi: "AI स्वास्थ्य स्कोर उत्पन्न करता है" },
  "step.4.desc":  { en: "Cross-validated indices produce health, stress, and yield forecasts with confidence intervals.", hi: "क्रॉस-वैलिडेटेड सूचकांक विश्वास अंतराल के साथ स्वास्थ्य, तनाव और उपज पूर्वानुमान तैयार करते हैं।" },
  "step.5.title": { en: "Gemini 3 Pro writes your report",  hi: "Gemini 3 Pro आपकी रिपोर्ट लिखता है" },
  "step.5.desc":  { en: "A narrative analysis in English and Hindi explains findings and recommends actions.", hi: "अंग्रेज़ी और हिंदी में एक विवरणात्मक विश्लेषण निष्कर्षों की व्याख्या करता है और कार्रवाई की सिफारिश करता है।" },
  "step.6.title": { en: "Alerts & FieldCert NFT",           hi: "अलर्ट और FieldCert NFT" },
  "step.6.desc":  { en: "Get WhatsApp/Telegram alerts and optionally mint a blockchain-certified field report.", hi: "WhatsApp/Telegram अलर्ट प्राप्त करें और वैकल्पिक रूप से एक ब्लॉकचेन-प्रमाणित खेत रिपोर्ट मिंट करें।" },

  // ── Data Sources ──────────────────────────────────────────────────────────
  "data.label":  { en: "Data Sources",                      hi: "डेटा स्रोत" },
  "data.title1": { en: "Five Sources of Truth,",            hi: "सत्य के पाँच स्रोत," },
  "data.title2": { en: "One Unified View",                  hi: "एक एकीकृत दृश्य" },
  "data.desc":   { en: "Every analysis pulls from five independent data pipelines, cross-validated and fused into a single field intelligence report.", hi: "प्रत्येक विश्लेषण पाँच स्वतंत्र डेटा पाइपलाइनों से खींचता है, क्रॉस-वैलिडेटेड और एकल खेत बुद्धिमत्ता रिपोर्ट में फ़्यूज़ किया गया।" },

  "data.satellite.name": { en: "Satellite Imagery",  hi: "उपग्रह चित्र" },
  "data.satellite.desc": { en: "Sentinel-2 RGB and NDVI, Sentinel-1 SAR for cloud-free imaging, and MODIS Land Surface Temperature with 8 computed spectral indices.", hi: "Sentinel-2 RGB और NDVI, क्लाउड-फ्री इमेजिंग के लिए Sentinel-1 SAR, और 8 गणित स्पेक्ट्रल सूचकांकों के साथ MODIS भूमि सतह तापमान।" },

  "data.weather.name": { en: "Weather Data",  hi: "मौसम डेटा" },
  "data.weather.desc": { en: "Historical records plus 7-day forecasts with computed agricultural indices: GDD, drought risk, heat stress, and water balance calculations.", hi: "ऐतिहासिक रिकॉर्ड और 7-दिवसीय पूर्वानुमान के साथ गणित कृषि सूचकांक: GDD, सूखा जोखिम, गर्मी तनाव और जल संतुलन गणना।" },

  "data.soil.name": { en: "Soil Analysis",  hi: "मिट्टी विश्लेषण" },
  "data.soil.desc": { en: "Comprehensive soil properties from 250m resolution global maps: organic carbon, pH, nitrogen, clay content, health scoring, and water holding capacity.", hi: "250m रिज़ॉल्यूशन वैश्विक मानचित्रों से व्यापक मिट्टी गुण: कार्बनिक कार्बन, pH, नाइट्रोजन, मिट्टी सामग्री, स्वास्थ्य स्कोरिंग और जल धारण क्षमता।" },

  "data.crop.name": { en: "Crop Calendar",  hi: "फसल कैलेंडर" },
  "data.crop.desc": { en: "Agro-climatic zone data with phenology templates for major Indian crops. Integrated pest and disease risk engine tuned to regional conditions.", hi: "प्रमुख भारतीय फसलों के लिए फेनोलॉजी टेम्पलेट्स के साथ कृषि-जलवायु क्षेत्र डेटा। क्षेत्रीय परिस्थितियों के अनुकूल एकीकृत कीट और रोग जोखिम इंजन।" },

  "data.market.name": { en: "Market Intelligence",  hi: "बाज़ार बुद्धिमत्ता" },
  "data.market.desc": { en: "Live mandi prices across Indian markets, minimum support price benchmarks, and revenue estimation models based on current yield forecasts.", hi: "भारतीय मंडियों में लाइव मंडी भाव, न्यूनतम समर्थन मूल्य बेंचमार्क और वर्तमान उपज पूर्वानुमान पर आधारित राजस्व अनुमान मॉडल।" },

  // ── Comparison ────────────────────────────────────────────────────────────
  "cmp.label":  { en: "Comparison",                   hi: "तुलना" },
  "cmp.title":  { en: "Why FieldMind Is Different",   hi: "FieldMind क्यों अलग है" },
  "cmp.desc":   { en: "Most farm advisory tools rely on a single data source. FieldMind fuses five.", hi: "अधिकांश खेत सलाहकार उपकरण एक ही डेटा स्रोत पर निर्भर होते हैं। FieldMind पाँच को फ़्यूज़ करता है।" },

  "cmp.col.capability":  { en: "Capability",            hi: "क्षमता" },
  "cmp.col.fieldmind":   { en: "FieldMind",             hi: "FieldMind" },
  "cmp.col.traditional": { en: "Traditional Advisory",  hi: "पारंपरिक सलाह" },
  "cmp.col.single":      { en: "Single-Source Apps",    hi: "एकल-स्रोत ऐप" },

  "cmp.r1.cap": { en: "Data Sources",      hi: "डेटा स्रोत" },
  "cmp.r1.fm":  { en: "5 fused sources",   hi: "5 फ़्यूज़ स्रोत" },
  "cmp.r1.tr":  { en: "Manual observation", hi: "मैनुअल अवलोकन" },
  "cmp.r1.ss":  { en: "1 source (weather or satellite)", hi: "1 स्रोत (मौसम या उपग्रह)" },

  "cmp.r2.cap": { en: "Spectral Indices",          hi: "स्पेक्ट्रल सूचकांक" },
  "cmp.r2.fm":  { en: "8 indices with heatmaps",   hi: "हीटमैप के साथ 8 सूचकांक" },
  "cmp.r2.ss":  { en: "NDVI only",                 hi: "केवल NDVI" },

  "cmp.r3.cap": { en: "AI Analysis",                              hi: "AI विश्लेषण" },
  "cmp.r3.fm":  { en: "Crop ID + yield forecast + Gemini 3 Pro",  hi: "फसल ID + उपज पूर्वानुमान + Gemini 3 Pro" },
  "cmp.r3.ss":  { en: "Basic threshold alerts",                   hi: "बुनियादी थ्रेशोल्ड अलर्ट" },

  "cmp.r4.cap": { en: "Blockchain Proof",                 hi: "ब्लॉकचेन प्रमाण" },
  "cmp.r4.fm":  { en: "ERC-721 FieldCert on Ethereum",   hi: "Ethereum पर ERC-721 FieldCert" },

  "cmp.r5.cap": { en: "Real-time Alerts",          hi: "रियल-टाइम अलर्ट" },
  "cmp.r5.fm":  { en: "WhatsApp + Telegram",       hi: "WhatsApp + Telegram" },
  "cmp.r5.tr":  { en: "Phone calls (delayed)",     hi: "फोन कॉल (देरी से)" },
  "cmp.r5.ss":  { en: "Email only",                hi: "केवल ईमेल" },

  "cmp.r6.cap": { en: "Bilingual Support",                  hi: "द्विभाषी समर्थन" },
  "cmp.r6.fm":  { en: "English + Hindi (AI-generated)",     hi: "अंग्रेज़ी + हिंदी (AI-जनित)" },
  "cmp.r6.tr":  { en: "Regional language only",             hi: "केवल क्षेत्रीय भाषा" },
  "cmp.r6.ss":  { en: "English only",                       hi: "केवल अंग्रेज़ी" },

  "cmp.r7.cap": { en: "Cost",                         hi: "लागत" },
  "cmp.r7.fm":  { en: "Free tier + Pro at ₹499/mo",   hi: "मुफ़्त + Pro ₹499/माह" },
  "cmp.r7.tr":  { en: "Varies widely",                hi: "व्यापक रूप से भिन्न" },
  "cmp.r7.ss":  { en: "$20-50/mo (USD pricing)",      hi: "$20-50/माह (USD)" },

  // ── Pricing ───────────────────────────────────────────────────────────────
  "price.label":  { en: "Pricing",                  hi: "मूल्य निर्धारण" },
  "price.title1": { en: "Start Free. Scale When",   hi: "मुफ़्त शुरू करें। जब तैयार हों" },
  "price.title2": { en: "You're Ready.",             hi: "तब विस्तार करें।" },
  "price.desc":   { en: "No credit card required. Upgrade to Pro for unlimited analyses and full platform access.", hi: "क्रेडिट कार्ड की ज़रूरत नहीं। असीमित विश्लेषण और पूर्ण प्लेटफ़ॉर्म एक्सेस के लिए Pro में अपग्रेड करें।" },

  "price.free.tier":  { en: "Free",                                  hi: "मुफ़्त" },
  "price.free.price": { en: "₹0 / month",                            hi: "₹0 / माह" },
  "price.free.desc":  { en: "Get started with core intelligence features.", hi: "मुख्य बुद्धिमत्ता सुविधाओं से शुरू करें।" },
  "price.free.f1":    { en: "3 field analyses per month",             hi: "प्रति माह 3 खेत विश्लेषण" },
  "price.free.f2":    { en: "Basic spectral indices (NDVI, NDWI)",    hi: "बुनियादी स्पेक्ट्रल सूचकांक (NDVI, NDWI)" },
  "price.free.f3":    { en: "7-day weather forecast",                 hi: "7-दिवसीय मौसम पूर्वानुमान" },
  "price.free.f4":    { en: "Soil health overview",                   hi: "मिट्टी स्वास्थ्य अवलोकन" },
  "price.free.f5":    { en: "English field reports",                  hi: "अंग्रेज़ी खेत रिपोर्ट" },
  "price.free.cta":   { en: "Start Free Analysis",                    hi: "मुफ़्त विश्लेषण शुरू करें" },

  "price.pro.tier":  { en: "Pro",                                   hi: "Pro" },
  "price.pro.price": { en: "₹499 / month",                          hi: "₹499 / माह" },
  "price.pro.desc":  { en: "Full platform access for serious farmers.", hi: "गंभीर किसानों के लिए पूर्ण प्लेटफ़ॉर्म एक्सेस।" },
  "price.pro.f1":    { en: "Unlimited field analyses",              hi: "असीमित खेत विश्लेषण" },
  "price.pro.f2":    { en: "All 8 spectral indices with heatmaps",  hi: "हीटमैप के साथ सभी 8 स्पेक्ट्रल सूचकांक" },
  "price.pro.f3":    { en: "Full AI narrative (EN + HI)",           hi: "पूर्ण AI वर्णन (अंग्रेज़ी + हिंदी)" },
  "price.pro.f4":    { en: "Yield forecasting & revenue estimation", hi: "उपज पूर्वानुमान और राजस्व अनुमान" },
  "price.pro.f5":    { en: "Blockchain FieldCert (NFT)",            hi: "ब्लॉकचेन FieldCert (NFT)" },
  "price.pro.f6":    { en: "WhatsApp & Telegram alerts",            hi: "WhatsApp और Telegram अलर्ट" },
  "price.pro.f7":    { en: "Market price intelligence",             hi: "बाज़ार मूल्य बुद्धिमत्ता" },
  "price.pro.f8":    { en: "Priority support",                      hi: "प्राथमिकता समर्थन" },
  "price.pro.cta":   { en: "Upgrade to Pro",                        hi: "Pro में अपग्रेड करें" },

  // ── Footer ────────────────────────────────────────────────────────────────
  "footer.tagline": { en: "Built for Indian Farmers. Powered by five data sources, machine learning, and the conviction that every acre deserves intelligence.", hi: "भारतीय किसानों के लिए बनाया गया। पाँच डेटा स्रोतों, मशीन लर्निंग और इस विश्वास से संचालित कि हर एकड़ बुद्धिमत्ता की हकदार है।" },
  "footer.about":   { en: "About",   hi: "हमारे बारे में" },
  "footer.contact": { en: "Contact", hi: "संपर्क" },
  "footer.privacy": { en: "Privacy", hi: "गोपनीयता" },
  "footer.terms":   { en: "Terms",   hi: "नियम" },
  "footer.rights":  { en: "FieldMind 2026. All rights reserved.", hi: "FieldMind 2026. सर्वाधिकार सुरक्षित।" },

  // ── Dashboard ─────────────────────────────────────────────────────────────
  "dash.myFields":       { en: "My Fields",          hi: "मेरे खेत" },
  "dash.newAnalysis":    { en: "New Analysis",        hi: "नया विश्लेषण" },
  "dash.alerts":         { en: "Alerts",              hi: "अलर्ट" },
  "dash.fieldcert":      { en: "FieldCert",           hi: "FieldCert" },
  "dash.settings":       { en: "Settings",            hi: "सेटिंग" },
  "dash.upgradePro":     { en: "Upgrade to Pro",      hi: "Pro में अपग्रेड करें" },
  "dash.collapse":       { en: "Collapse",            hi: "संकुचित करें" },
  "dash.signOut":        { en: "Sign out",            hi: "साइन आउट" },
  "dash.notifications":  { en: "Notifications",       hi: "सूचनाएँ" },
  "dash.noNotifs":       { en: "No notifications yet", hi: "अभी तक कोई सूचना नहीं" },
  "dash.markAllRead":    { en: "Mark all read",       hi: "सभी पढ़े हुए चिह्नित करें" },
  "dash.viewAllAlerts":  { en: "View All Alerts",     hi: "सभी अलर्ट देखें" },
};
