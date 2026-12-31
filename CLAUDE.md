# App da Fazenda

App pessoal de gestão agrícola: compras, vendas, estoque, máquinas, contas a pagar e a receber e custo de produção. Um único usuário, no celular e no computador, muitas vezes sem internet. Responda e escreva telas, comentários e commits em português do Brasil.

## Regras que não podem ser quebradas

1. **Funciona sem internet.** Abrir, lançar e consultar não podem depender da rede. Nada de CDN: biblioteca nova vai para `lib/`.
2. **Nenhum dado se perde.** Registro não é apagado, é marcado com `cancelado: true` e continua no histórico. Toda gravação de registro passa por `gravar()` em `app.js`, que também alimenta a auditoria.
3. **O repositório é público, e o site também.** Nunca coloque aqui dados reais (valores, notas, CPF/CNPJ, nomes de pessoas ou da fazenda), senhas nem chave secreta do Supabase. Isso vale para este arquivo, testes, exemplos e commits. A chave `sb_publishable_` em `config.js` é pública por definição.
4. **O que entra na `main` vai ao ar** pelo GitHub Pages, e os aparelhos se atualizam sozinhos. Trabalhe em um branch e só junte à `main` com autorização do usuário.
5. **O banco é o de produção; não há banco de teste.** Não altere tabelas, funções ou dados no Supabase sem mostrar o SQL e receber autorização. Antes, peça que ele baixe a cópia em Dados > Cópia completa.

## Arquitetura

HTML, CSS e JavaScript puros, sem framework, sem npm e sem etapa de compilação. Os arquivos da raiz são o código-fonte e também o que é publicado. A ordem dos `<script>` em `index.html` importa.

| Arquivo | Papel |
|---|---|
| `core.js` | Cálculos de estoque, contas, rateios e custos. Sem tela e sem banco. |
| `app.js` | Telas, formulários e leitura da pasta de notas fiscais |
| `banco.js` | IndexedDB, fila de envio, sincronização, login e atualização do app |
| `planilha.js` | Excel "Plan vs Realizado", com fórmulas |
| `lcdpr.js` | Arquivo do LCDPR, leiaute 1.3 |
| `lcar.js` | Cópia de segurança restaurável no programa LCAR |
| `sw.js` | Guarda os arquivos para uso sem internet |
| `supabase/banco.sql` | Tabelas e funções do banco |

- Conta nova vai em `core.js`, não na tela. Saldos e custos são sempre recalculados a partir dos registros; só o fechamento da lavoura grava uma foto do custo.
- `core.js`, `planilha.js`, `lcdpr.js` e `lcar.js` também carregam no Node com `require`, o que permite testar sem navegador.
- Texto vindo de usuário, nota ou arquivo passa por `h()` antes de entrar em `innerHTML`.
- A CSP de `index.html` bloqueia script embutido e conexão fora do Supabase. Não a afrouxe.

### Sincronização

- `gravar()` põe o registro no aparelho e na fila; `banco.js` primeiro envia, depois baixa. Quem ordena as mudanças é o servidor (`seq`), não o relógio do aparelho.
- O app só acessa o banco pelas funções `enviar()` e `mudancas()`. As tabelas têm RLS e nenhum acesso direto. Mantenha assim, junto com a exigência do segundo fator.
- Em conflito, vale a última edição enviada, e a anterior fica em `auditoria`.
- **Coleção nova exige dois lugares:** `COLS` em `app.js` e a lista dentro de `enviar()` em `supabase/banco.sql`. Atualize o banco antes de publicar o app; senão, o servidor recusa os registros.
- Aparelhos podem estar com a versão anterior ou com dados antigos: campo novo precisa de valor padrão e campo existente não muda de significado.

## Regras de negócio

- **Custo:** o insumo entra no custo da lavoura quando é usado, não quando é comprado ou pago. Estoque por custo médio ponderado.
- **Lavouras separadas:** pivô e sequeiro são lavouras distintas, mesmo com a mesma cultura e safra.
- **Energia:** vai por padrão para a lavoura irrigada. O sequeiro nunca recebe energia nem manutenção do pivô.
- **Modelos de planilha:** grãos em sacas de 60 kg e silagem em toneladas. A exportação tem somente a aba "Plan vs Realizado".
- **Orçado e realizado:** lançar no momento em que acontece deve bastar para a planilha ficar pronta no fim da safra.
- **Copiar orçamento:** sugere a última safra da mesma cultura.
- **Notas fiscais:** o app lê os XML de uma pasta configurável uma vez por dia, quando está aberto, e tem um botão de busca imediata. Uma nota nunca pode entrar duas vezes.
- **LCAR:** entra o que tem nota fiscal, pela nota inteira, em receitas e despesas. Sem nota, só custo de funcionário.
- **Fora do escopo:** planejamento agronômico e lançamento por funcionários.

Se um pedido contrariar uma destas regras, avise antes de implementar. Não invente alíquota, prazo ou leiaute da Receita: confira na fonte oficial.

## Antes de publicar

1. Confira a sintaxe de todos os arquivos alterados: `node --check app.js`.
2. Se mexeu em cálculo, rode o caso no Node com dados fictícios e compare com a conta feita à mão.
3. Se mexeu em tela, abra com `python3 -m http.server` e confira em largura de celular (360 px) e de computador. **Esse endereço local usa o banco de produção:** não entre com a conta real para testar gravação; simule as respostas do Supabase.
4. Se mexeu em `banco.js` ou `sw.js`, teste também: abrir sem internet, lançar sem internet e enviar ao reconectar.
5. **Gere a versão nova, sempre por último.** Sem isso, os aparelhos continuam com o código antigo. Rode na raiz:

```bash
node <<'EOF'
const fs = require('fs'), sw = fs.readFileSync('sw.js', 'utf8');
const quando = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).replace(/\/(\d\d),/, '/20$1,');
fs.writeFileSync('config.js', fs.readFileSync('config.js', 'utf8').replace(/VERSAO = '[^']*'/, `VERSAO = '${quando}'`));
const arq = JSON.parse(sw.match(/ARQ = (\[.*?\]);/)[1]), hash = require('crypto').createHash('sha256');
for (const a of arq) hash.update(fs.readFileSync(a === './' ? 'index.html' : a));
const v = 'fazenda-' + hash.digest('hex').slice(0, 10);
fs.writeFileSync('sw.js', sw.replace(/fazenda-[0-9a-f]{10}/, v));
console.log(v, quando);
EOF
```

Arquivo novo que o app carrega precisa entrar na lista `ARQ` de `sw.js` antes desse comando. `README.md`, `CLAUDE.md` e `supabase/` ficam de fora.
