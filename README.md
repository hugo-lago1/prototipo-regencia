# Ictus

<p align="center"><img src="assets/ictus-logo.png" alt="Logo provisório do Ictus" width="256" /></p>

*Antes Protótipo de Regência. Logo provisório.*

Protótipo de um sistema para o **ensino de regência**. Ele usa a câmera do celular ou do computador para rastrear a mão de quem rege. A tela é dividida em quatro quadrantes, um para cada naipe da orquestra (**Cordas**, **Madeiras**, **Metais** e **Percussão**). O quadrante onde está a mão acende, indicando que aquele naipe está "ativo". Um gráfico ao vivo mostra a **amplitude do movimento**, ou seja, se o gesto é grande ou pequeno.

## A ideia de 2006

Em 2006, foi elaborada uma proposta de pesquisa sobre o uso de tecnologia no ensino de regência, que chegou a ser submetida ao CNPq, mas não foi aprovada. A proposta imaginava um sistema capaz de dar retorno visual ao estudante de regência sobre o naipe indicado e sobre a amplitude do gesto. Este protótipo retoma essa ideia com recursos que hoje rodam diretamente no navegador.

## Como usar (modo livre)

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

## Peças para estudar (novo)

Ao escolher uma peça no seletor, o protótipo toca a música **seguindo o seu gesto**, mostra a **partitura com cursor**, o **padrão de regência** esperado e um **palco animado**.

| Peça | Trecho | Compasso | Padrão |
|---|---|---|---|
| Bach, coral “O Haupt voll Blut und Wunden” (Paixão segundo São Mateus, BWV 244, nº 54) | frases 1–2 (4 compassos) ou coral completo (8 frases, 16 compassos, com a repetição) | 4/4 | 4 tempos |
| Beethoven, Sinfonia nº 5, 1º mov. (Allegro con brio) | compassos 1–21 | 2/4 | 2 tempos |

- **Andamento:** cada *ictus* (mão que desce e sobe, o mesmo detector do “Andamento estimado”) dá um tempo. O andamento é a média móvel dos intervalos entre os seus ictus. O primeiro ictus começa a peça.
- **Dinâmica:** a amplitude do gesto controla o volume. Gesto pequeno = *p*, gesto grande = *f* (o rótulo “Dinâmica tocada” mostra *pp* a *ff*).
- **Fermatas:** o som fica sustentado (a dinâmica fica congelada) até um novo gesto, que funciona como **corte**. O gesto seguinte reinicia o movimento.
- **Padrão de regência:** diagrama de 2 ou 4 tempos com o tempo atual destacado e, com a câmera ligada, também uma versão discreta sobre a imagem.
- **Entradas:** antes de cada entrada o naipe pisca (“prepare a entrada”). O app procura um **gesto de preparação** (mão subindo, mão alta ou dedo apontando) do lado da tela em que o naipe está. É uma checagem **permissiva** e só informa “sinal visto” ou “sem sinal”; não há nota.
- **Palco:** vista de cima, disposição moderna (violinos I à esquerda, violinos II, violas, violoncelos à direita, contrabaixos atrás dos violoncelos, madeiras ao centro, metais atrás, tímpanos ao fundo). No coral, as quatro vozes S A T B. Cada naipe brilha enquanto toca, mais forte quando o volume é maior.
- **Partitura:** gerada em ABC a partir dos **mesmos dados de notas que tocam** e desenhada com [abcjs](https://www.abcjs.net/) (CDN). Coral: 4 pautas (S, A, T, B). Beethoven: redução com oboés, clarinetes, fagotes, trompetes, tímpanos e cordas. O seletor “Exibir” alterna entre **partitura reduzida completa** e **destacar só a voz que entra** (escurece as demais pautas).
- **Modo demonstração (sem câmera):** barra de espaço = um tempo, **C** = sinal de entrada, **1–5** = dinâmica (*pp* a *ff*), **R** = reiniciar. Há também botões na tela e uma “Regência automática (demo)” que toca a peça inteira sozinha, incluindo as fermatas.

## Partituras e fontes

As notas foram **conferidas contra fontes independentes**, não digitadas de memória:

- **Bach:** duas transcrições independentes do mesmo coral (MusicXML do corpus do *music21*, de Margaret Greentree, e a edição Humdrum de Craig Sapp a partir da 4ª ed. Breitkopf/Dörffel das *371 Choralgesänge*). Alturas, durações e fermatas são **idênticas** nas quatro vozes. O coral completo repete a primeira parte (linhas 3–4 com a mesma música das linhas 1–2). A numeração dos compassos do app é a da execução “desenrolada”.
- **Beethoven:** notas e ritmos do arquivo MIDI da orquestra completa (mfiles.co.uk), **conferidos compasso a compasso** contra a partitura CCARH/MuseData (PDF) e contra uma redução para piano. Notas, entradas escalonadas (violinos II c. 6, violas c. 7, violinos I c. 8, repetidas nos c. 10–12), fermatas (c. 2, 5 e 21) e o crescendo dos c. 18–21 coincidem. O arquivo de dados é `score-data.js`; os scripts de geração e de conferência estão em `tools/`.
- **Simplificações conhecidas:** na partitura reduzida do Beethoven **flautas e trompas tocam (e aparecem no palco), mas não têm pauta própria**; as pautas mostradas são oboés (rotulada “Fl./Ob.”), clarinetes, fagotes, trompetes (“Tpa./Tpt.”), tímpanos e cordas; ritmos quantizados em semicolcheias; clarinetes e trompetes escritos no **som real** (não transpostos); no coral, o texto aparece por frase na tela, não por sílaba sob a nota; o som é sintetizado (sem amostras).

## Limitações atuais (protótipo)

- O som é sintetizado (sem amostras), só para dar referência de timbre. Não substitui uma gravação.
- A detecção de ictus e dos sinais de entrada é simples e foi pensada para ser tolerante; pode errar com iluminação ruim ou com a mão parcialmente fora do quadro.
- O padrão de regência é uma referência padrão; o estilo de gesto é pessoal.
- Para o Beethoven, o andamento padrão de estudo é bem mais lento que a indicação do compositor (mínima = 108).

## Testes

```bash
python3 -m http.server 8000     # abra http://localhost:8000
node tests/scores.test.mjs      # confere os dados das peças (notas, fermatas, ABC)
node tests/beat.test.mjs        # confere o detector de ictus (sensibilidade, falhas, modo canhoto)
```

## Tecnologias

- **HTML, CSS e JavaScript** puros, sem etapa de build e sem backend (site estático).
- **`getUserMedia`** para acessar a câmera.
- **[MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) – HandLandmarker**, carregado via CDN (jsDelivr), para detectar os 21 pontos da mão em tempo real.
- **Canvas 2D** para desenhar os pontos da mão, o rastro do gesto e o gráfico de amplitude.
- **Web Audio API** para o retorno sonoro opcional e para sintetizar as peças (vozes, cordas, madeiras, metais e tímpanos).
- **[abcjs](https://www.abcjs.net/)** (CDN) para desenhar a partitura com cursor.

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
