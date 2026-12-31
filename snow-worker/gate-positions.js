// Gate positions from Traffic Scotland’s public map, keyed by its details page IDs.
(function(root){
  const positions={
    32:[56.680283,-5.094964],
    34:[56.465545,-4.723145],
    35:[55.824509,-2.86714],
    36:[55.773271,-2.792418],
    37:[56.811971,-3.457272],
    38:[57.001774,-3.393437],
    39:[57.164837,-3.229121],
    40:[57.21908,-3.266515],
    41:[58.133524,-3.636551],
    42:[57.060115,-4.088637],
    43:[56.906523,-4.237364],
    44:[56.755318,-3.800446],
    46:[57.008042,-4.263264],
    47:[57.802753,-5.0563],
    48:[57.695085,-4.789068],
    52:[57.403476,-2.651855],
    53:[56.514497,-4.76838],
    54:[56.939181,-4.239245],
    55:[58.179416,-3.508832],
  };

  // Share the same map between the worker parser and offline route checks.
  if(typeof module==='object' && module.exports)module.exports=positions;
  else root.WayfinderGatePositions=positions;
})(globalThis);
