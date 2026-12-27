[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, "railway:ref", "ref:crs", railway; true)][timeout:180];
area["ISO3166-1"="CH"]["admin_level"="2"]->.z;
nwr(area.z)[railway~"^(station|halt)$"][name~"^(Aarau|Bâle-CFF/SNCF|Bâle|CFF/SNCF|Bâle-CFF|SNCF|Basel Bad Bf|Bern|Buchs|Chur|Coppet|Fribourg|Genève Aéroport|Genève Eaux-Vives|Genève Eaux|Vives|Genève-Cornavin|Genève|Cornavin|Killwangen-Spreitenbach|Killwangen|Spreitenbach|La Plaine|Landquart|Lausanne|Lenzburg|Morges|Nyon|Olten|Othmarsingen|Palézieux|Pfäffikon SZ|Romont|Rupperswil|Sargans|Siebnen-Wangen|Siebnen|Wangen|Thalwil|Unterterzen|Vallorbe|Wädenswil|Ziegelbrücke|Zürich HB|Zürich Wiedikon)$",i];
out center;
