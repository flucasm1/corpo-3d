# Corpo 3D interativo

Corpo humano em 3D para o navegador, com 136 músculos e regiões separados por lado, esqueleto com 24 regiões ósseas, corpo grafite com contorno verde e seleção por toque. Feito com Three.js e React Three Fiber, a partir do modelo anatômico Z-Anatomy.

Uso informativo: não serve para diagnóstico nem para fins clínicos.

## O que tem aqui

- `public/3d/`: o modelo adaptado (`corpo.glb`, 92 mil triângulos) e seus mapas de relevo, fibras e identificação dos músculos; e o esqueleto (`ossos.glb`, 73 mil triângulos), baixado só quando a camada de ossos é aberta.
- `src/`: o componente que exibe o corpo (`BodyCanvas.tsx`), com os shaders em GLSL.
- `pipeline/`: os scripts que transformam o arquivo original do Z-Anatomy no modelo adaptado.
- `licenca-original/`: os avisos de licença que acompanham o Z-Anatomy.

## Como usar

Copie `src/` para o projeto e `public/3d/` para a pasta pública, de modo que os arquivos respondam em `/3d/…`. As classes de estilo do nome que aparece ao passar o mouse são do Tailwind CSS.

```tsx
<div style={{ position: 'relative', height: 640 }}>
  <BodyCanvas spots={[{ spot: 'quadriceps_d', color: '#FF3B3B', active: true }]} mark={null}
    onPick={(p) => console.log(p.spot, p.muscle)}
    onReady={() => {}} onError={() => {}} />
</div>
```

Pela `ref`, `face(graus)` vira o corpo, `focus(região)` aproxima de uma região e `center()` volta ao corpo inteiro. As cores do corpo e do contorno ficam em `src/shaders.ts`.

Com `layer="osso"`, o corpo vira só o contorno e o esqueleto aparece dentro. As chaves dos ossos começam com `osso-`, como `osso-tibia_d`.

O componente só funciona no navegador. Em Next.js, carregue com `dynamic(..., { ssr: false })`. As chaves das regiões estão em `src/regions.ts`; o final `_e` é o lado esquerdo do corpo e `_d`, o direito.

## Como refazer o modelo

1. Baixe `Z-Anatomy.zip` em https://github.com/Z-Anatomy/Models-of-human-anatomy e extraia em `pipeline/baixado/`, de modo que exista `pipeline/baixado/Z-Anatomy/Startup.blend`.
2. Dentro de `pipeline/`, rode `npm install`, `npm run importar`, `npm run gerar` e `npm run ossos`. É preciso ter Node.js 22 ou mais novo e cerca de 8 GB de memória livre.

A malha sai sempre igual. Os mapas podem variar de forma imperceptível de uma execução para outra, porque são calculados em paralelo.

## O que foi alterado em relação ao original

Seleção dos músculos superficiais, união com a superfície do corpo, ajuste de volumes, espelhamento, simplificação das malhas, separação por músculo e lado, seleção e nomes em português dos ossos, ajuste da posição dos ossos de braços e pernas, conversão para GLB e criação dos mapas de relevo e fibras a partir das próprias malhas. As partes do original com cláusula não comercial (ouvido interno e rim) não são usadas.

## Licença e créditos

Todo o conteúdo deste repositório, modelo e código, está sob [CC BY-SA 4.0](LICENSE). Você pode usar, adaptar e redistribuir, inclusive comercialmente, dando os créditos e mantendo a mesma licença.

- **Z-Anatomy**, CC BY-SA 4.0: https://github.com/Z-Anatomy/Models-of-human-anatomy
- **BodyParts3D**, The Database Center for Life Science, CC BY 4.0: https://lifesciencedb.jp/bp3d/

Os autores originais não apoiam nem são responsáveis por esta adaptação. As bibliotecas usadas (Three.js, React Three Fiber, glTF-Transform, meshoptimizer, sharp) têm licenças próprias e não estão incluídas aqui.
