# Ferramentas de geração e conferência das partituras

Scripts usados para gerar `score-data.js` e conferir as notas (não fazem parte do site).
Os caminhos apontam para `/workspace/regencia-src/`, onde ficaram as fontes baixadas:

- Bach: `bwv244.54.mxl` (music21, https://github.com/cuthbertlab/music21) e `chor074.krn` (https://github.com/craigsapp/bach-371-chorales).
- Beethoven: MIDI https://www.mfiles.co.uk/downloads/beethoven-symphony5-1.mid, partitura CCARH (IMSLP) e redução para piano (https://github.com/musetrainer/library).

`gen_data.py` gera os dados; `verifica_bach.py` compara as duas fontes do coral; `verifica_beethoven_reducao.py` compara o MIDI com a redução para piano.
