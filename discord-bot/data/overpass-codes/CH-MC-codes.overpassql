[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, "railway:ref", "ref:crs", railway; true)][timeout:180];
area["ISO3166-1"="CH"]["admin_level"="2"]->.z0;
area["ISO3166-1"="ES"]["admin_level"="2"]->.z1;
area["ISO3166-1"="GB"]["admin_level"="2"]->.z2;
area["ISO3166-1"="IT"]["admin_level"="2"]->.z3;
area["ISO3166-1"="LI"]["admin_level"="2"]->.z4;
area["ISO3166-1"="MC"]["admin_level"="2"]->.z5;
(
  nwr(area.z0)[railway~"^(station|halt)$"][name~"^(Aarau|Bâle-CFF/SNCF|Bâle|CFF/SNCF|Bâle-CFF|SNCF|Basel Bad Bf|Bern|Buchs|Chur|Coppet|Fribourg|Genève Aéroport|Genève Eaux-Vives|Genève Eaux|Vives|Genève-Cornavin|Genève|Cornavin|Killwangen-Spreitenbach|Killwangen|Spreitenbach|La Plaine|Landquart|Lausanne|Lenzburg|Morges|Nyon|Olten|Othmarsingen|Palézieux|Pfäffikon SZ|Romont|Rupperswil|Sargans|Siebnen-Wangen|Siebnen|Wangen|Thalwil|Unterterzen|Vallorbe|Wädenswil|Ziegelbrücke|Zürich HB|Zürich Wiedikon)$",i];
  nwr(area.z1)[railway~"^(station|halt)$"][name~"^(Canfranc|Figueras|Figueras - Vilafant|Vilafant|Girona|Irun|Portbou)$",i];
  nwr(area.z2)[railway~"^(station|halt)$"][name~"^(Alexandra Palace|Ashford|Bank .London.|Bank|Basingstoke|Brockley|Brookwood|Byfleet New Haw|Camden Road|Clapham Junction|Coulsdon South|Crystal Palace|Doncaster|Dover|Earlswood .Surrey.|Earlswood|East Croydon|Eastleigh|Ebbsfleet International|Faversham|Folkestone|Gatwick Airport|Grantham|Harringay|Hatfield|Hitchin|Horsham|Huntingdon|London Blackfriars|London Bridge|London Euston|London King's Cross|London St Pancras|London Saint Pancras|London Victoria|London Waterloo|New Cross Gate|New Malden|New Southgate|Newark North Gate|Norwood Junction|Peterborough|Purley|Queenstown Road|Raynes Park|Redhill|Retford|Sandy|Shawford|South Croydon|South Hampstead|Southampton Airport|Southampton Central|Southampton Terminus|St Denys|Saint Denys|Stevenage|Surbiton|Sydenham|Three Bridges|Welwyn Garden City|West Hampstead|Weybridge|Wimbledon|Winchester|Woking|York)$",i];
  nwr(area.z3)[railway~"^(station|halt)$"][name~"^(Arquata Scrivia|Avigliana|Bardonecchia|Bianzè|Bordighera|Brescia|Bressana-Bottarone|Bressana|Bottarone|Bussoleno|Castelrosso|Chivasso|Cogoleto|Desenzano del Garda-Sirmione|Desenzano del Garda|Sirmione|Finale Ligure Marina|Genova Brignole|Genova Piazza Principe|Genova Pra|Genova Sampierdarena|Genova Sestri Ponente Aeroporto|Genova Voltri|Laigueglia|Melzo|Milano Centrale|Milano Certosa|Milano Lambrate|Milano Porta Garibaldi|Milano Rogoredo|Novara|Pavia|Peschiera del Garda|Rezzato|Rho|Rho Fiera|Ronco Scrivia|Rovato|Santhià|Savona|Segrate|Settimo|Sommacampagna-Sona|Sommacampagna|Sona|Torino Porta Nuova|Torino Porta Susa|Torino Stura|Tortona|Treviglio Centrale|Ventimiglia|Vercelli|Verona Porta Nuova|Voghera)$",i];
  nwr(area.z4)[railway~"^(station|halt)$"][name~"^(Schaan-Vaduz|Schaan|Vaduz)$",i];
  nwr(area.z5)[railway~"^(station|halt)$"][name~"^(Monaco Monte-Carlo|Monaco Monte|Carlo)$",i];
);
out center;
