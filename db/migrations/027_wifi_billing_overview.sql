INSERT INTO knowledge (id, system, title, content, tags, source_url, published)
VALUES (
  'wifi-billing-overview', 'general', 'Biashara ya Wi-Fi na mfumo wa vocha',
  $facts$Biashara ya Wi-Fi ni kutoa intaneti kwa watu kwenye eneo unalohudumia na kuwatoza kwa matumizi yao. Wi-Fi billing ni mfumo wa kuuza na kudhibiti ufikiaji wa mtandao huo.
Mteja anaunganisha simu kwenye Wi-Fi, anafungua ukurasa wa kuingia, halafu anaingiza vocha au anachagua kifurushi na kulipia. Baada ya mfumo kuthibitisha vocha au malipo, mteja anapata intaneti kwa muda au kiasi cha data alichonunua.
Mmiliki wa biashara anahitaji intaneti kutoka kwa mtoa huduma, vifaa vya kusambaza Wi-Fi, na mfumo wa kusimamia vocha au malipo. WoteFy na LubFy ni mifano ya mifumo inayotolewa na Connect Solution.$facts$,
  'wifi wifi billing hotspot internet vouchers kiswahili vocha maana biashara kuuza wifi kuanza portal', NULL, true
) ON CONFLICT (id) DO NOTHING;
