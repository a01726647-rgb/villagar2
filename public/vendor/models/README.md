# Modelo de detección de piso y paredes

`Xenova/segformer-b0-finetuned-ade-512-512` (conversión a ONNX de `nvidia/segformer-b0-finetuned-ade-512-512`),
descargado de Hugging Face. Reconoce 150 clases de ADE20K (pared, piso, techo, muebles…).

**Licencia:** NVIDIA Source Code License for SegFormer (https://github.com/NVlabs/SegFormer/blob/master/LICENSE).
Solo permite uso **no comercial** (investigación, evaluación, proyectos escolares). Para un uso comercial hay que
reemplazarlo por un modelo de segmentación con licencia comercial y ajustar `public/segment.js`
(índices de clase `WALL`, `FLOOR`, `CEILING`).
