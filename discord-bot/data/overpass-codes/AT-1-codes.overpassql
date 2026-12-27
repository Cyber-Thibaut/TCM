[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, "railway:ref", "ref:crs", railway; true)][timeout:180];
area["ISO3166-1"="AT"]["admin_level"="2"]->.z;
nwr(area.z)[railway~"^(station|halt)$"][name~"^(Bischofshofen|Bludenz|Feldkirch|Golling-Abtenau|Golling|Abtenau|Hallein|Hochfilzen|Innsbruck Hbf|Innsbruck Hauptbahnhof|Innsbruck Westbahnhof|Jenbach|Kitzbühel|Kufstein|Landeck-Zams|Landeck|Zams|Langen am Arlberg|Ötztal|Saalfelden|Salzburg Gnigl|Salzburg Hbf|Salzburg Hauptbahnhof|Schwarzach-St.Veit|Schwarzach-SaintVeit|Schwarzach|St.Veit|St Johann in Tirol|Saint Johann in Tirol|St. Anton am Arlberg|Saint Anton am Arlberg|Telfs-Pfaffenhofen|Telfs|Pfaffenhofen|Wörgl Hbf|Wörgl Hauptbahnhof|Zell am See)$",i];
out center;
