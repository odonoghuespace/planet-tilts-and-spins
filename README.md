# Planet Tilts and Spins

The planets (plus Ceres and Pluto) side by side, each turning at its true sidereal rotation period about its true axis tilt. A slider moves between equal sizes and true relative scale.

**Live:** https://odonoghuespace.github.io/planet-tilts-and-spins/

An interactive version of James O'Donoghue's animations *The tilts, rotations of planets and two dwarf planets* and *The PLANETS to scale not only in size, but also in their tilt and rotation speed*.

## Controls

- **Equal size ↔ True scale:** sizes blend logarithmically; at true scale the layout matches the to-scale animation.
- **Ceres & Pluto:** show or hide the two dwarf planets (off by default).
- **1 Earth day =** speed, from 0.25 s per Earth day to real time. Space pauses.
- **View angle:** height of the viewpoint above the orbital plane (12° by default, as in the animations; 0° shows the tilts exactly in the picture plane).
- **H** hides the controls.

Arrows point along each body's angular momentum, so every body spins anticlockwise seen from its arrow tip; obliquities above 90° (Venus, Uranus, Pluto) mean retrograde rotation. Jupiter and Saturn are drawn with their true flattening, and Saturn's ring texture is remapped onto the true ring radii (C ring inner edge 74,658 km, B ring 91,975–117,507 km, A ring 122,340–136,775 km).

## Sources

**Rotation periods (sidereal) and obliquities**
- NASA Planetary Fact Sheets (D. R. Williams, NSSDCA): radii, flattening, obliquities, and the periods of Mercury, Earth, Mars, Jupiter (System III), Neptune and Pluto.
- Venus 243.0226 d: Margot et al. (2021), *Nature Astronomy* 5, 676.
- Saturn 10 h 33 m 38 s: Mankovich et al. (2019), *ApJ* 871, 1.
- Uranus 17 h 14 m 52 s: Lamy et al. (2025), *Nature Astronomy*.
- Ceres 9.074 h: Chamberlain et al. (2007), *Icarus* 188, 451; obliquity ≈ 4°: Ermakov et al. (2017), *GRL* 44, 2652.

**Surface maps**
- Mercury, Venus (cloud tops), Earth and its clouds, Mars, Jupiter, Saturn and rings, Uranus, Neptune: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0, based on NASA mission data.
- Ceres: Dawn Framing Camera global mosaic, NASA/JPL-Caltech/UCLA/MPS/DLR/IDA, via USGS Astrogeology.
- Pluto: New Horizons global colour map (PIA11707), NASA/JHUAPL/SwRI. The far south was in darkness during the 2015 flyby and is filled with a smooth neutral tone.

Rendering uses [three.js](https://threejs.org) (MIT). `tools/` holds the scripts that prepared the textures.

## Licence

Code: MIT (see `LICENSE`). The surface maps keep their own terms above: Solar System Scope maps are CC BY 4.0; NASA imagery is public domain.
