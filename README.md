# Protótipo de Regência

Protótipo de um sistema para o **ensino de regência**. Ele usa a câmera do celular ou do computador para rastrear a mão de quem rege. A tela é dividida em quatro quadrantes, um para cada naipe da orquestra (**Cordas**, **Madeiras**, **Metais** e **Percussão**). O quadrante onde está a mão acende, indicando que aquele naipe está "ativo". Um gráfico ao vivo mostra a **amplitude do movimento**, ou seja, se o gesto é grande ou pequeno.

## A ideia de 2006

Em 2006, foi elaborada uma proposta de pesquisa sobre o uso de tecnologia no ensino de regência, que chegou a ser submetida ao CNPq, mas não foi aprovada. A proposta imaginava um sistema capaz de dar retorno visual ao estudante de regência sobre o naipe indicado e sobre a amplitude do gesto. Este protótipo retoma essa ideia com recursos que hoje rodam diretamente no navegador.

## Como usar

1. Abra o link do protótipo no navegador (Chrome, Edge, Firefox ou Safari atualizados). É preciso estar em **HTTPS**, como no GitHub Pages, ou em `localhost`.
2. Toque em **Iniciar câmera** e permita o acesso à câmera. No celular, o ideal é usar a câmera frontal, que aparece espelhada como um espelho.
3. Posicione-se de frente para a câmera, com a mão visível, e faça gestos de regência.
4. Observe:
   - o **quadrante** em que está a ponta do indicador acende (naipe ativo);
   - o **gráfico de amplitude** dos últimos 8 segundos (linha azul = amplitude, linha tracejada amarela = tamanho do gesto);
   - os indicadores **Tamanho do gesto** (pequeno / médio / grande), **Dinâmica sugerida** (de *pianissimo* a *fortissimo*) e **Andamento estimado** (BPM aproximado).
5. Opcional: ative o botão **Som** para ouvir um tom simples para cada naipe ativo. O volume acompanha a energia do gesto. Ele vem desligado por padrão.
6. O botão **⇄ Câmera** alterna entre a câmera frontal e a traseira, quando houver as duas.

Disposição dos quadrantes na tela:

```
┌────────────┬────────────┐
│  Cordas    │  Madeiras  │
├────────────┼────────────┤
│  Metais    │ Percussão  │
└────────────┴────────────┘
```

**Privacidade:** todo o processamento acontece no próprio navegador. Nenhuma imagem é enviada para servidores.

## Tecnologias

- **HTML, CSS e JavaScript** puros, sem etapa de build e sem backend (site estático).
- **`getUserMedia`** para acessar a câmera.
- **[MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) – HandLandmarker**, carregado via CDN (jsDelivr), para detectar os 21 pontos da mão em tempo real.
- **Canvas 2D** para desenhar os pontos da mão, o rastro do gesto e o gráfico de amplitude.
- **Web Audio API** para o retorno sonoro opcional.

### Como a amplitude é calculada

A amplitude combina dois fatores, medidos a partir da ponta do indicador:

- **velocidade** da mão (o quanto ela se desloca por segundo);
- **tamanho do gesto** (a diagonal da área percorrida pela mão no último segundo, aproximadamente).

O **andamento estimado** é calculado a partir das mudanças de direção vertical da mão (o "ictus" de cada tempo). É apenas uma aproximação.

## Publicação no GitHub Pages

1. Envie estes arquivos para um repositório no GitHub.
2. Em **Settings → Pages**, escolha a branch `main` e a pasta `/ (root)`.
3. O site ficará disponível em um endereço `https://<usuário>.github.io/<repositório>/`.

Link do GitHub Pages: https://hugo-lago1.github.io/prototipo-regencia/

## Créditos

Protótipo desenvolvido com a ajuda do **Grok**.

## Licença

Distribuído sob a licença [MIT](LICENSE).
