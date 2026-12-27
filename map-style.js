/* Stylised "game map" MapLibre style (OpenMapTiles schema, OpenFreeMap tiles).
   Flat matte colours, wide soft roads, blue-grey buildings, no street labels, city names only at valley zoom. */
window.mapStyle = function (theme="day") {
  const S = "openmaptiles", T = "transportation";
  const LAND = "#B4BCC6", WATER = "#3FA7B8";
  const cls = (...c) => ["match", ["get", "class"], c, true, false];
  const lines = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
  const notTunnel = ["!=", ["get", "brunnel"], "tunnel"];
  const w = (...st) => ["interpolate", ["exponential", 1.5], ["zoom"], ...st];
  const road = (id, klass, minzoom, color, widths) => ({
    id, type: "line", source: S, "source-layer": T, minzoom, filter: ["all", lines, notTunnel, klass],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": w(...widths) }
  });
  const layers = [
    { id: "bg", type: "background", paint: { "background-color": LAND } },
    { id: "rock", type: "fill", source: S, "source-layer": "landcover", filter: cls("rock"), paint: { "fill-color": "#BDB8A8" } },
    { id: "farm", type: "fill", source: S, "source-layer": "landcover", filter: cls("farmland"), paint: { "fill-color": "#B9BEAF" } },
    { id: "grass", type: "fill", source: S, "source-layer": "landcover", filter: cls("grass"), paint: { "fill-color": "#A3C09B" } },
    { id: "wood", type: "fill", source: S, "source-layer": "landcover", filter: cls("wood"), paint: { "fill-color": "#6FA17B" } },
    { id: "wet", type: "fill", source: S, "source-layer": "landcover", filter: cls("wetland"), paint: { "fill-color": "#8DBFB0" } },
    { id: "sand", type: "fill", source: S, "source-layer": "landcover", filter: cls("sand"), paint: { "fill-color": "#E0D08A" } },
    { id: "resid", type: "fill", source: S, "source-layer": "landuse", filter: cls("residential", "suburb", "neighbourhood"), paint: { "fill-color": "#B9C1CB" } },
    { id: "commerce", type: "fill", source: S, "source-layer": "landuse", filter: cls("commercial", "retail", "industrial", "railway"), paint: { "fill-color": "#ABB4C0" } },
    { id: "park", type: "fill", source: S, "source-layer": "park", paint: { "fill-color": "#7FB58A" } },
    { id: "pitch", type: "fill", source: S, "source-layer": "landuse", filter: cls("pitch", "playground", "stadium", "cemetery"), paint: { "fill-color": "#8EBF92" } },
    { id: "water-halo", type: "line", source: S, "source-layer": "water", layout: { "line-join": "round" }, paint: { "line-color": "#9CD6DD", "line-width": w(8, 4, 14, 14, 18, 30), "line-blur": 2 } },
    { id: "river-halo", type: "line", source: S, "source-layer": "waterway", filter: cls("river"), layout: { "line-cap": "round" }, paint: { "line-color": "#9CD6DD", "line-width": w(8, 4, 14, 18, 18, 48), "line-blur": 2 } },
    { id: "water", type: "fill", source: S, "source-layer": "water", paint: { "fill-color": WATER } },
    { id: "water-band", type: "line", source: S, "source-layer": "water", layout: { "line-join": "round" }, paint: { "line-color": "#62BFCC", "line-width": w(8, 2, 14, 7, 18, 16), "line-blur": 2 } },
    { id: "river", type: "line", source: S, "source-layer": "waterway", filter: cls("river"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": WATER, "line-width": w(8, 1.6, 14, 9, 18, 28) } },
    { id: "bld-flat", type: "fill", source: S, "source-layer": "building", minzoom: 13, maxzoom: 15, paint: { "fill-color": "#8FA3BF", "fill-opacity": .92 } },
    road("minor", cls("minor"), 13.5, "#D3D8DC", [13.5, 1.6, 16, 6.5, 20, 30]),
    road("major", cls("tertiary", "secondary", "primary", "trunk"), 7, "#D3D8DC", [7, 1.6, 12, 6, 16, 16, 20, 46]),
    road("freeway", cls("motorway"), 5, "#D9D6BE", [5, 2.4, 12, 10, 16, 22, 20, 60]),
    { id: "freeway-lane", type: "line", source: S, "source-layer": T, minzoom: 13, filter: ["all", lines, notTunnel, cls("motorway")], layout: { "line-cap": "butt" }, paint: { "line-color": "#E9E6D2", "line-width": 1, "line-dasharray": [4, 4] } },
    { id: "bld-3d", type: "fill-extrusion", source: S, "source-layer": "building", minzoom: 14.5,
      paint: { "fill-extrusion-color": "#9AAEC9", "fill-extrusion-height": ["*", .75, ["coalesce", ["get", "render_height"], 6]], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": .96, "fill-extrusion-vertical-gradient": true } },
    { id: "place-city", type: "symbol", source: S, "source-layer": "place", minzoom: 6, maxzoom: 12.5, filter: cls("city", "town"),
      layout: { "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-transform": "uppercase", "text-letter-spacing": .2, "text-max-width": 8 },
      paint: { "text-color": "rgba(42,49,69,.72)", "text-halo-color": "rgba(255,255,255,.7)", "text-halo-width": 1.6 } }
  ];
  if(theme!=="day"){
    const colors={
      bg:"#242539",resid:"#242539",commerce:"#292940",grass:"#264448",pitch:"#265152",park:"#275556",
      wood:"#224547",farm:"#2b3842",rock:"#3b394d",wet:"#29575c",sand:"#605568",
      water:"#2d93ad",river:"#368eae","water-band":"#4198ac","water-halo":"#1b495c","river-halo":"#1b495c",
      "bld-flat":"#393c57","bld-3d":"#434463",minor:"#52536d",major:"#73758f",freeway:"#9b93a2","freeway-lane":"#817b91"
    };
    if(theme==="sunset")Object.assign(colors,{
      bg:"#554158",resid:"#614859",commerce:"#524057",grass:"#465255",park:"#456867",wood:"#365c59",
      water:"#38899e",river:"#4396ab","bld-flat":"#755969","bld-3d":"#926878",minor:"#a37a81",major:"#f9b582",freeway:"#ffcc88"
    });
    for(const layer of layers){
      if(colors[layer.id])layer.paint[layer.type+"-color"]=colors[layer.id];
      if(layer.id==="place-city")Object.assign(layer.paint,{"text-color":"#c8c6db","text-halo-color":"#171721","text-halo-width":2});
    }
  }
  return { version: 8, name: "life-hud", glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { [S]: { type: "vector", url: "https://tiles.openfreemap.org/planet" } }, layers };
};
