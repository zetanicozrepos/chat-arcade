// A slow aurora with glass discs at the edges. The middle stays calm, for the words.
export const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.b1{stop-color:#04060b}
.b2{stop-color:#070817}
.b3{stop-color:#0c0616}
.c{stop-color:#12a5b8}
.v{stop-color:#6a45d8}
.r{stop-color:#c43a78}
.g{stop-color:#13a07f}
.m{animation:drift 46s ease-in-out infinite alternate}
.m2{animation:drift2 58s ease-in-out infinite alternate}
.m3{animation:drift3 70s ease-in-out infinite alternate}
.l1{animation:lens 64s ease-in-out infinite alternate}
.l2{animation:lens2 80s ease-in-out infinite alternate}
@keyframes drift{from{transform:translate(-60px,-20px)}to{transform:translate(170px,70px)}}
@keyframes drift2{from{transform:translate(70px,30px)}to{transform:translate(-190px,-60px)}}
@keyframes drift3{from{transform:translate(-40px,40px)}to{transform:translate(140px,-80px)}}
@keyframes lens{from{transform:translate(0px,0px)}to{transform:translate(-70px,90px)}}
@keyframes lens2{from{transform:translate(0px,0px)}to{transform:translate(90px,-70px)}}
</style>
<defs>
<linearGradient id="base" x1="0" y1="0" x2="1" y2="1"><stop class="b1" offset="0" stop-color="#04060b"/><stop class="b2" offset=".55" stop-color="#070817"/><stop class="b3" offset="1" stop-color="#0c0616"/></linearGradient>
<radialGradient id="cy"><stop class="c" offset="0" stop-color="#12a5b8" stop-opacity=".72"/><stop class="c" offset=".5" stop-color="#12a5b8" stop-opacity=".26"/><stop class="c" offset="1" stop-color="#12a5b8" stop-opacity="0"/></radialGradient>
<radialGradient id="vi"><stop class="v" offset="0" stop-color="#6a45d8" stop-opacity=".72"/><stop class="v" offset=".5" stop-color="#6a45d8" stop-opacity=".26"/><stop class="v" offset="1" stop-color="#6a45d8" stop-opacity="0"/></radialGradient>
<radialGradient id="ro"><stop class="r" offset="0" stop-color="#c43a78" stop-opacity=".66"/><stop class="r" offset=".5" stop-color="#c43a78" stop-opacity=".22"/><stop class="r" offset="1" stop-color="#c43a78" stop-opacity="0"/></radialGradient>
<radialGradient id="gr"><stop class="g" offset="0" stop-color="#13a07f" stop-opacity=".6"/><stop class="g" offset=".5" stop-color="#13a07f" stop-opacity=".2"/><stop class="g" offset="1" stop-color="#13a07f" stop-opacity="0"/></radialGradient>
<linearGradient id="pane" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".4" stop-color="#fff" stop-opacity=".08"/><stop offset=".7" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
</defs>
<rect width="1600" height="1000" fill="url(#base)"/>
<g class="m"><ellipse cx="230" cy="190" rx="660" ry="330" fill="url(#cy)" transform="rotate(-18 230 190)"/></g>
<g class="m2"><ellipse cx="1330" cy="250" rx="620" ry="380" fill="url(#vi)" transform="rotate(24 1330 250)"/></g>
<g class="m3"><ellipse cx="1290" cy="900" rx="640" ry="300" fill="url(#ro)" transform="rotate(-14 1290 900)"/></g>
<g class="m2"><ellipse cx="260" cy="880" rx="600" ry="280" fill="url(#gr)" transform="rotate(16 260 880)"/></g>
<g class="l1"><circle cx="1395" cy="270" r="205" fill="url(#pane)" stroke="url(#rim)" stroke-width="2.5"/><circle cx="1220" cy="455" r="66" fill="url(#pane)" stroke="url(#rim)" stroke-width="2"/></g>
<g class="l2"><circle cx="190" cy="735" r="165" fill="url(#pane)" stroke="url(#rim)" stroke-width="2.5"/><circle cx="370" cy="885" r="48" fill="url(#pane)" stroke="url(#rim)" stroke-width="2"/></g>
</svg>`
