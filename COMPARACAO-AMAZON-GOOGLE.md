# Capas e resumos: Amazon x Google (06/12/2026)

Amostra fixa de 150 livros do catálogo (sorteio com semente 42), consultados nas duas fontes pelo ISBN.
O script e os dados brutos ficaram na pasta temporária do Claude, e não neste projeto. Para repetir, peça para rodar de novo.

## Capas

| | Amazon | Google Books |
|---|---|---|
| Livros com capa | **119 (79%)** | 31 (21%) |
| Tamanho (mediana) | 333 x 500 px | 128 x 194 px (miniatura); 1.635 x 2.507 px na versão grande (24 livros) |
| Capa vazia | 0 | 2 |
| Tempo por busca | 0,3 s | 0,6 s |
| Sem como buscar | 9 (ISBN que começa com 979: a Amazon só aceita o ISBN de 10 dígitos) | 0 |

- As duas fontes têm capa: 20. Só a Amazon: 99. Só o Google: 11. Nenhuma: 20.
- Juntas, cobrem 130 dos 150 livros (87%).

## Resumos

- **Amazon:** não tem resumo por um meio permitido (não há API aberta para isso).
- **Google:** dos 150 livros, achou 117. Desses, **9 estavam errados**: o Google devolveu o livro "The Global ISBN Handbook", que não tem nada a ver. Outros 17 eram de **outra edição**.
- **Na edição certa**, o Google trouxe resumo para **58 livros (39%)**, em português, com cerca de 900 letras (mediana).
- O catálogo atual **não** tem nenhum resumo com o texto errado do "ISBN Handbook".

## Conclusão

- **Capas:** a Amazon cobre quase 4 vezes mais livros, numa qualidade boa para o site. O Google é mais limpo para usar (pela API, com crédito e link), mas falha em livros brasileiros recentes.
- **Resumos:** só o Google serve, e só quando é a mesma edição (confira o ISBN da resposta).
- **Ordem sugerida para as capas:** Google na versão grande, quando for a mesma edição; depois a Amazon; depois a Open Library. Com o crédito no rodapé.
- **Ordem sugerida para os resumos:** Google (mesma edição), depois BrasilAPI/CBL, depois a planilha.
- **Cuidado:** a busca do Google por ISBN às vezes devolve um livro qualquer. Aceitar só a resposta cujo ISBN bate com o do livro.
