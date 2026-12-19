# Timer de reprodução

O ouvinte pode definir quando o rádio vai pausar e retomar a gravação do mesmo ponto no dia seguinte. O controle fica no player principal e no compacto. A contagem começa ao escolher uma duração e continua durante pausas manuais e trocas de gravação. Alterar o tempo inicia uma nova contagem a partir daquele momento.

## Avaliação pelos princípios do SAP Fiori

O incremento é adequado à escuta noturna. A principal qualidade é permitir que a pessoa escolha um tempo e deixe o celular de lado. O risco que ainda precisa de validação é a continuidade da reprodução e a precisão do corte no iPhone bloqueado.

| Princípio | Avaliação no Itatiaia Gravador |
| --- | --- |
| Orientado ao papel | O controle atende ao ouvinte no momento da escuta. As decisões sobre formatos de áudio e carregamento ficam com o sistema. |
| Adaptável | O player principal e o compacto compartilham a contagem. Em 320 px de largura, o diálogo coube sem rolagem horizontal e os botões mediram ao menos 44 px de altura. O comportamento em segundo plano no iOS ainda precisa de teste físico. |
| Simples | Uma duração predefinida inicia o timer com um toque no diálogo. A entrada personalizada atende quem prefere outro intervalo. Alterar ou cancelar fica no mesmo lugar. |
| Coerente | O campo “Pausa em” exibe tempo restante. A barra e o visor continuam representando a edição inteira. O botão “Continuar” preserva o sentido habitual depois do corte. |
| Agradável | A pausa dispensa intervenção, preserva o ponto e evita começar outra edição. Uma breve interrupção ao trocar a fonte pode ser perceptível em redes lentas. Vale medi-la em uso real. |

A avaliação é uma revisão de interação com base nos [cinco princípios do SAP Fiori](https://learning.sap.com/courses/introducing-sap-abap-platform-fundamentals/introducing-sap-fiori-1). A experiência mantém a identidade visual do rádio. A percepção de conforto precisa ser confirmada com ouvintes.

## Decisão técnica

O prazo absoluto permanece em `sessionStorage` na mesma aba. A cada início, alteração, retomada ou busca, o player calcula o ponto de corte na linha do tempo da gravação. Se o prazo ultrapassa a edição atual, a próxima recebe o tempo restante. O cancelamento restaura a fonte completa.

Para as gravações CBR do [fluxo de gravação](../.github/workflows/gravar.yml), o parâmetro `endMs` de `/api/files/[id]/` pede um MP3 que vai do início da gravação até o último quadro completo anterior ou igual ao corte. O início fixo preserva as posições e permite buscar diretamente no trecho. A API confere o perfil de saída do FFmpeg, MPEG-1 Layer III mono a 44,1 kHz e 96 kbit/s, o cabeçalho Info, os primeiros quadros e o tamanho do arquivo. Recalcula a duração e o tamanho no cabeçalho, sem recodificar. Um quadro dura cerca de 26 ms.

As leituras do Drive continuam limitadas a 2 MiB cada. A API responde com a extensão real do recurso virtual, inclusive nas buscas por bytes. Entrega os blocos sob demanda e cancela a leitura quando o cliente se desconecta. O cache de perfis inclui o ID, a versão e o tamanho da gravação. O prazo é individual.

O fim do trecho salva a posição e inibe o avanço automático. O fim natural da edição mantém o comportamento do catálogo. Se a API não reconhecer o formato ou não puder carregar o trecho, o player tenta a gravação original e informa que a pausa pode atrasar com a tela bloqueada.

## Limites e verificação

O prazo usa o relógio e o arquivo limita a quantidade de áudio disponível. Uma espera de rede, uma interrupção do sistema ou uma queda de conexão podem separar os dois tempos. O timer em JavaScript continua verificando o prazo quando a página pode executar código. O corte no próprio arquivo protege a escuta contínua mesmo quando o evento de pausa atrasa.

No laboratório, o teste com WebKit em Linux usou MP3 sintético, respostas simuladas do Drive e uma saída de áudio virtual. Com um timer de um minuto e a página ocupada durante o encerramento, a posição avançou 60,03 s. A captura já registrava silêncio antes de a página voltar a responder. A posição foi preservada e a retomada ocorreu na mesma gravação.

Antes de afirmar precisão na tela bloqueada, repetir no Safari do iPhone e no app instalado na tela de início.

1. Iniciar em um ponto salvo, escolher um minuto e bloquear a tela. Medir o instante em que o som cessa independentemente da atualização do visor.
2. Desbloquear e confirmar a mesma edição, o ponto preservado e a ausência de avanço automático. Usar “Continuar”.
3. Repetir com uma duração maior, alteração, cancelamento, busca, pausa manual, interrupção de rede e controles da tela bloqueada.
4. Iniciar perto do fim de uma edição e conferir a passagem do saldo para a seguinte. Em um arquivo incompatível, verificar o aviso e o funcionamento do timer em primeiro plano.

Os testes de regressão rodam com `npm test`. O build de produção usa `npm run build`.
