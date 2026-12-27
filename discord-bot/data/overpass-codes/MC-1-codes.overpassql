[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, "railway:ref", "ref:crs", railway; true)][timeout:180];
area["ISO3166-1"="MC"]["admin_level"="2"]->.z;
nwr(area.z)[railway~"^(station|halt)$"][name~"^(Monaco Monte-Carlo|Monaco Monte|Carlo)$",i];
out center;
