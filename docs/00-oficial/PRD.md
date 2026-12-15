# PRD — FitHub

**Versão:** 1.2.0
**Data:** 2026-11-21 (planos e vínculo revistos em 2026-11-30; dados de saúde em 2026-12-09; painel de admin em
2026-12-14)
**Dono:** Tito Stauffer
**Status:** Em revisão

> Este é o documento oficial de produto do FitHub. Onde ele conflitar com
> documentos da primeira versão (hoje só no histórico do git, ver
> [docs/HISTORICO.md](../HISTORICO.md)), **vale este**. Decisões técnicas ficam em
> [ENGENHARIA.md](ENGENHARIA.md); a divisão do trabalho fica em
> [BACKLOG.md](BACKLOG.md).

Legenda: **FATO** = decidido · **PREMISSA** = assumido, ainda não validado ·
**QUESTÃO** = em aberto (ver seção 21).

---

## 1. Visão geral do produto

**Nome:** FitHub

**Descrição:** plataforma SaaS que conecta personal trainers e nutricionistas
aos seus clientes. O profissional prescreve treinos ou dietas e acompanha a
evolução; o cliente recebe as prescrições, registra o que fez e acompanha seu
próprio progresso.

**Resumo:** o FitHub tem três lados independentes:

| Lado | Quem usa | Onde | O que faz |
|---|---|---|---|
| **Personal** | Personal trainer (academia no futuro) | Web | Monta fichas de treino, avalia o aluno, acompanha execução e evolução |
| **Nutricionista** | Nutricionista | Web | Monta planos alimentares, avalia o paciente, acompanha aderência e evolução |
| **Cliente** | Aluno / paciente | App mobile | Recebe treino e dieta, registra execução, peso, medidas, fotos e recordes |

O cliente pode contratar **só personal, só nutricionista, os dois ou nenhum**
(nesse caso usa o app sozinho para registrar seus treinos e sua evolução).

**Visão de produto:** ser a ferramenta de trabalho do profissional autônomo de
fitness e nutrição no Brasil, com o cliente como dono dos próprios dados e do
próprio histórico.

**Modelo de negócio (FATO, revisto em 30/11/2026):** o profissional paga uma assinatura
mensal por faixa de clientes ativos, com um plano grátis para começar. O cliente com
vínculo ativo tem tudo liberado, pago pelo profissional. Sem vínculo, o cliente usa o
básico de graça ou assina o Plus. A plataforma não intermedeia pagamento entre cliente e
profissional (seção 9.2).

---

## 2. Problema

**Problema:** personal trainers e nutricionistas autônomos acompanham seus
clientes com ferramentas genéricas e espalhadas (planilha, PDF, WhatsApp,
papel). O cliente recebe a ficha ou a dieta, mas não tem onde registrar o que
fez de forma que o profissional enxergue.

**Situação atual (PREMISSA — validar com profissionais):**
- A ficha de treino e o plano alimentar são entregues em PDF ou imagem.
- O acompanhamento depende do cliente relatar por mensagem.
- Avaliações corporais ficam em planilhas ou papel, sem histórico fácil de
  comparar.
- Personal e nutricionista do mesmo cliente não compartilham informações
  básicas (peso, medidas, condições de saúde), e o cliente repete os dados para
  cada um.
- Quando o cliente troca de profissional, perde o histórico.

**Impacto:**
- O profissional gasta tempo com tarefa manual e tem pouca visibilidade da
  aderência, o que dificulta ajustar a prescrição.
- O cliente perde motivação por não enxergar a própria evolução.
- O histórico do cliente fica preso ao profissional ou se perde.

---

## 3. Contexto

- Existe uma primeira versão do backend (módulos identity, patients, training e
  nutrition) e do frontend web, construída a partir da especificação anterior.
  Ela serve de referência, mas a arquitetura muda para microsserviços (ver
  [ENGENHARIA.md](ENGENHARIA.md)).
- No Brasil, a prescrição de dieta é atividade privativa do nutricionista (CRN)
  e a prescrição de treino é do profissional de educação física (CREF).
- Dados de saúde, medidas e fotos de corpo são **dados pessoais sensíveis**
  pela LGPD e exigem consentimento específico e controle de acesso.
- Há consultoria presencial e online. No online o profissional não consegue
  aferir dobras cutâneas, então a avaliação precisa funcionar com medidas
  feitas pelo próprio cliente.

---

## 4. Objetivos

**GOAL-01** — O profissional consegue montar e entregar uma ficha de treino ou
um plano alimentar completo pela plataforma, sem depender de PDF ou planilha.

**GOAL-02** — O profissional enxerga o que o cliente realmente executou
(treino por série, refeições cumpridas) e a evolução corporal ao longo do tempo.

**GOAL-03** — O cliente tem, num só app, o treino e a dieta do dia e o registro
do que fez, com a própria evolução visível.

**GOAL-04** — O cliente informa seus dados uma única vez e controla com qual
profissional compartilha.

**GOAL-05** — O cliente mantém todo o seu histórico ao trocar ou encerrar o
vínculo com um profissional.

**GOAL-06** — Validar que profissionais autônomos pagam assinatura pela
ferramenta.

**GOAL-07** — Manter o cliente no FitHub quando o acompanhamento acaba: ele leva o
histórico, continua usando no grátis ou no Plus e traz o próximo profissional.

---

## 5. Fora dos objetivos (non-goals)

- **NON-GOAL-01** — Intermediar pagamento entre cliente e profissional.
- **NON-GOAL-02** — Atender academias com vários personais e gestor (o modelo
  de dados deve permitir, mas não entra no MVP).
- **NON-GOAL-03** — Recomendações ou geração automática de treino ou dieta por IA.
- **NON-GOAL-04** — Integração direta com wearables e balanças inteligentes. Desde o E15, o app lê o app
  de saúde do aparelho (Apple Saúde e Health Connect, seção 9.15), onde qualquer relógio escreve; o FitHub não
  fala com o relógio nem com a balança e não escreve no app de saúde (decisão do Tito em 29/11/2026).
- **NON-GOAL-05** — Notificações push (lembretes e alertas ficam para depois).
- **NON-GOAL-06** — Chat entre profissional e cliente.
- **NON-GOAL-07** — Modo offline no app.
- **NON-GOAL-08** — Marketplace de profissionais ou de fichas prontas.
- **NON-GOAL-09** — Outros idiomas além de pt-BR.
- **NON-GOAL-10** — Dieta para cliente sem nutricionista.

---

## 6. Usuários

### Personal trainer (autônomo)
- **Contexto:** atende alunos presencialmente ou online, monta fichas e
  reavalia periodicamente.
- **Necessidade:** montar fichas rápido a partir de uma base de exercícios,
  entregar ao aluno com vídeo de execução, ver se o aluno treinou e quanto
  evoluiu em carga e medidas.
- **Valor:** menos trabalho manual, mais visibilidade, aparência profissional.

### Nutricionista
- **Contexto:** atende pacientes presencialmente ou online, monta planos
  alimentares e reavalia composição corporal.
- **Necessidade:** montar planos com alimentos de uma base confiável e macros
  calculados, oferecer substituições, ver se o paciente cumpre o plano.
- **Valor:** menos cálculo manual, acompanhamento real da aderência.

### Cliente (aluno / paciente)
- **Contexto:** treina, faz dieta ou os dois, com ou sem profissional.
- **Necessidade:** saber o que fazer hoje, registrar fácil, ver a evolução.
- **Valor:** clareza, motivação e posse do próprio histórico.

### Administrador da plataforma
- **Contexto:** Tito / operação.
- **Necessidade:** gerenciar contas, assinaturas e a base de exercícios e
  alimentos, pelo painel de admin (seção 9.16), sem nunca ver dado de saúde.

---

## 7. Stakeholders

| Stakeholder | Interesse | Impacto |
|---|---|---|
| Fundador (produto e engenharia) | Validar o modelo de assinatura com o menor escopo possível | Define prioridades e constrói |
| Profissionais (pagantes) | Ferramenta que poupe tempo e passe credibilidade | Determinam receita e adoção |
| Clientes | App simples, grátis com profissional e com o básico sem ele, e o Plus opcional | Determinam engajamento, que é o valor que o profissional percebe |
| Conselhos (CREF/CRN) | Prescrição feita por profissional habilitado | Restrição regulatória |
| Titulares de dados (LGPD) | Controle e segurança dos dados sensíveis | Restrição legal |

---

## 8. Jornadas

### 8.1 Profissional começa a usar
```
Profissional se cadastra (web)
   ↓
Informa dados profissionais (tipo: personal ou nutri, nº CREF/CRN)
   ↓
Usa o plano Início (grátis até 3 alunos ou pacientes, com o registro conferido) ou assina
o Profissional ou o Ilimitado (seção 9.2)
   ↓
Convida um cliente (e-mail, link ou código) e diz por quantos meses vai o
acompanhamento; quem não tem conta se cadastra pelo link
   ↓
Cliente vê a duração, aceita e autoriza o compartilhamento dos dados
   ↓
Profissional vê a ficha do cliente e faz a primeira avaliação
   ↓
Profissional monta a ficha de treino / o plano alimentar e publica
```

### 8.2 Cliente usa no dia a dia
```
Cliente abre o app
   ↓
Vê o próximo treino da sequência (ex.: "Treino B") e as refeições do dia
   ↓
Executa o treino registrando cada série (carga e reps pré-preenchidas)
   ↓
Marca cada refeição como feita / parcial / não feita e a alternativa usada
   ↓
Vê evolução: cargas, recordes, peso, medidas, aderência
```

### 8.3 Cliente sem profissional
```
Cliente se cadastra no app
   ↓
Preenche perfil e perfil de saúde
   ↓
Usa o grátis (treino, peso, 1 ficha própria) ou assina o Plus pela web
   ↓
(Opcional) Aceita convite de um profissional no futuro
```

### 8.4 Fim do vínculo
```
Cliente ou profissional encerra o vínculo, ou a data do acompanhamento passa
sem renovação (o vínculo vence e se encerra 30 dias depois)
   ↓
Profissional perde acesso aos dados novos e aos compartilhados do cliente (BR-05)
   ↓
Profissional mantém apenas o que ele prescreveu (registro do trabalho)
   ↓
Cliente mantém todo o histórico (no grátis, as fotos seguem a BR-16) e ganha 30 dias de Plus
```

### 8.5 Troca de profissional
```
Cliente com personal (ou nutri) ativo recebe convite de outro da mesma área
   ↓
Ao aceitar, o app oferece encerrar o vínculo atual e aceitar o novo, num passo só
   ↓
Cliente escolhe se o novo personal vê o histórico de treinos e recordes anteriores
   ↓
O profissional anterior perde o acesso na hora
```

---

## 9. Requisitos funcionais

### 9.1 Conta e acesso
- **FR-01** — Cadastro e login por e-mail e senha, e login com Google.
- **FR-02** — Recuperação de senha por e-mail.
- **FR-03** — O usuário tem um tipo de conta: profissional (personal ou
  nutricionista) ou cliente. Uma mesma pessoa pode ter as duas, com a mesma
  conta (QUESTÃO-02, decidida).
- **FR-04** — O profissional informa seu número de registro (CREF ou CRN) no
  cadastro. No MVP o registro é só declarado: o formato é validado e a
  existência no conselho não (QUESTÃO-08, decidida). Formato aceito: número
  de 1 a 6 dígitos e UF de emissão; no CREF, também a categoria (G ou P).
- **FR-60** — O plano Início (grátis) só libera depois que um admin confere o
  registro na consulta pública do conselho (decisão do Tito em 30/11/2026). O
  registro conferido aparece para o cliente como "registro conferido". Os planos
  pagos não exigem a conferência, porque pagar para ganhar o Plus de outra conta
  não compensa.

### 9.2 Planos e assinatura

Decisão do Tito em 30/11/2026, depois de uma pesquisa de preços do mercado (MFIT Personal, Tecnofit,
Dietbox, Nutrium, Trainerize, Hevy e MyFitnessPal). Ela substitui o plano único de R$ 200/mês da DEV-0098.

- **FR-05** — O profissional assina um plano mensal pela faixa de alunos ou pacientes ativos (clientes ativos, no
  código). Ativo é o vínculo ativo: vínculo vencido ou encerrado não conta.
- **FR-06** — Sem assinatura ativa, ou acima do limite do plano, o profissional não cria nem edita
  prescrições, mas o cliente continua vendo o que já recebeu.
- **FR-61** — O cliente sem vínculo ativo usa o plano grátis ou assina o Plus. O cliente com vínculo ativo
  tem tudo do Plus, pago pelo profissional.

| Plano | Para quem | Preço | O que libera |
|---|---|---|---|
| Cliente grátis | Cliente sem vínculo ativo | R$ 0 | O básico (tabela abaixo) |
| Cliente Plus | Cliente sem vínculo ativo | R$ 14,90/mês ou R$ 119,90/ano | Tudo do cliente, sem limite |
| Cliente acompanhado | Cliente com vínculo ativo | R$ 0, pago pelo profissional | Tudo do Plus, enquanto o vínculo durar |
| Profissional Início | Personal ou nutricionista | R$ 0 até 3 alunos ou pacientes ativos | Prescrição, avaliação e evolução, com o registro conferido (FR-60) |
| Profissional | Personal ou nutricionista | R$ 49,90/mês até 15 alunos ou pacientes ativos | Prescrição, avaliação e evolução |
| Profissional Ilimitado | Personal ou nutricionista | R$ 99,90/mês | Alunos ou pacientes ilimitados |

- **Termo por profissão (decisão do Tito em 14/12/2026, DEV-0356):** "cliente" é o nome interno (código, API e
  eventos continuam `client`). No texto exibido, o personal vê "alunos", a nutricionista vê "pacientes", quem tem as
  duas profissões vê "alunos e pacientes" no texto comum, e o app fala com a pessoa por "você". Os planos dizem
  "alunos ou pacientes ativos". As mensagens de erro da API e os e-mails seguem a mesma regra: o termo do tipo do
  vínculo quando o serviço o tem, ou "aluno ou paciente" (DEV-0360); o training diz "aluno" e o nutrition
  "paciente", porque cada um atende uma profissão só (DEV-0365). A regra de escrita está no
  [guia](identidade-visual.md#quem-o-profissional-acompanha).
- **O plano profissional não libera nada para a própria conta:** o uso pessoal de quem também é cliente
  segue o plano de cliente.
- **Valores sem código:** mudar o preço não exige mudar código; onde os números ficam e quando o preço novo vale
  estão no item **Números editáveis**, abaixo.
- **Meio de pagamento:** Asaas, pelo checkout hospedado dele, só com cartão de crédito em cobrança recorrente
  automática (decisão de 26/11/2026). O Asaas coleta os dados do pagador, inclusive o CPF ou CNPJ, e o
  FitHub não pede nem guarda esse dado. Pix e boleto ficam para depois do MVP.
- **O Plus é vendido só pela web** (decisão do Tito em 30/11/2026): o app mostra o que é do Plus e o que está
  no limite, mas não mostra preço nem link de pagamento, pelas regras das lojas, que exigem a cobrança delas
  (taxa de 15% a 30%) para assinatura vendida no app.
- **Fim do vínculo:** quando o vínculo vence ou é encerrado, o cliente ganha 30 dias de Plus, contados do fim do
  último dia de acompanhamento ou do encerramento, o que vier antes (DEV-0236). Cada vínculo dá os seus 30 dias uma
  vez só, e eles não se somam: vale o fim mais tardio entre os vínculos do cliente (decisão do Agent, para revisão
  do Tito).
- **Teste e preço de lançamento:** o teste de 14 dias e o preço de lançamento da DEV-0098 saem, porque o plano
  Início cumpre o papel do teste sem prazo. Na virada (decisão do Tito em 01/12/2026, DEV-0230), quem estava no
  teste vai para o Início, e quem pagou o plano antigo fica no Ilimitado até o fim do período pago. Até a
  conferência do registro (DEV-0231), o Início valia sem ela; desde a DEV-0231, só com o registro conferido.
- **Números editáveis (decisão do Tito em 01/12/2026; painel na DEV-0331):** preços e limites de clientes ativos de
  cada plano mudam sem código; o limite do Início pode ser zero. Desde a DEV-0331, o admin troca esses números pelo
  painel (seção 9.16), sem reiniciar; a configuração só dá os valores da primeira subida. O limite novo vale na hora
  para todos. O preço novo vale para o checkout e a troca de plano feitos depois da troca; o período já pago não muda.
  Na assinatura já viva no Asaas, por decisão do Tito em 14/12/2026 (DEV-0361), o preço novo vale na próxima
  cobrança: quando a próxima cobrança dela confirma, a assinatura passa ao preço novo, e a cobrança seguinte vem nele.
  A assinatura do profissional informa o valor que ele paga hoje e o preço novo, quando houver. O preço do Plus do
  cliente continua na configuração e só vale para assinatura nova.

**O que é grátis e o que é pago para o cliente:**

| Recurso | Grátis | Plus ou acompanhado |
|---|---|---|
| Registrar treino e peso | Sim | Sim |
| Ficha própria | 1 ficha | Ilimitadas no Plus; com personal ativo, só para consulta (DEV-0256) |
| Gráficos e análises de evolução | Últimos 90 dias | Todo o período |
| Lista dos registros (treinos, peso, medidas, fotos e prescrições recebidas) | Todo o histórico, sempre; as fotos saem depois de 6 meses sem entrar no app, com aviso (BR-16) | Todo o histórico, sempre |
| Recordes | Automáticos | Automáticos e manuais |
| Medidas e % de gordura online | Não | Sim |
| Envio de fotos de evolução | Não | Sim |
| Registro de refeições | Não | Sim: no plano da nutricionista vinculada ou, sem vínculo, no último plano recebido (só no Plus) |
| Ver o que já recebeu e exportar os próprios dados | Sempre (as fotos, até a exclusão da BR-16) | Sempre |

- **FR-62** — O cliente sempre vê e exporta os próprios dados, inclusive as fotos e avaliações que já tem,
  qualquer que seja o plano (LGPD). O plano limita o que é novo e as análises (gráficos de evolução além de 90
  dias), nunca a vista nem a exportação dos registros, que ficam completos em qualquer plano. As exceções são as
  fotos de quem está no grátis e não entra no app há 6 meses, apagadas com aviso 30 dias antes (QUESTÃO-11,
  ADR-012), e os totais diários de saúde, guardados por 13 meses em qualquer plano (BR-18). O painel de saúde é
  análise: no grátis, mostra só a última semana (FR-72), mas a exportação traz todos os totais guardados.

### 9.3 Perfil do cliente (dono: cliente)
- **FR-07** — O cliente mantém seu perfil: nome, data de nascimento, gênero,
  objetivo (ex.: emagrecimento, hipertrofia, condicionamento, saúde).
- **FR-08** — O cliente mantém seu perfil de saúde: condições gerais
  (diabetes, hipertensão, gravidez, cirurgias recentes, outras) com campo
  livre.
- **FR-09** — A idade é calculada a partir da data de nascimento.

### 9.4 Vínculo e consentimento
- **FR-10** — O profissional convida um cliente por e-mail, link ou código.
  O cliente também pode se vincular informando o código do profissional. O
  profissional não cria a conta do cliente: quem não tem conta abre o link, se
  cadastra com o e-mail do convite já preenchido e cai direto no aceite.
- **FR-11** — Ao aceitar, o cliente vê exatamente quais dados serão
  compartilhados e dá consentimento explícito.
- **FR-12** — O cliente vê seus vínculos ativos e pode encerrar qualquer um a
  qualquer momento. O profissional também pode encerrar.
- **FR-13** — O cliente tem no máximo 1 personal e 1 nutricionista ativos ao
  mesmo tempo. Ao aceitar o convite de outro profissional da mesma área, o app
  oferece encerrar o vínculo atual e aceitar o novo num passo só, com
  confirmação.
- **FR-63** — O profissional registra até quando vai o acompanhamento (a data
  da próxima consulta ou o fim do pacote): no convite, como duração de 1 a 12
  meses (3 por padrão, e 3 pelo código pessoal), que a tela de aceite mostra ao
  cliente, e a cada renovação, como data de hoje até 12 meses à frente. Os dois
  lados recebem aviso 7 dias antes, na tela (web e app) e por e-mail, sem
  notificação push (NON-GOAL-05).
- **FR-64** — Na data, sem renovação, o vínculo fica vencido: o profissional
  perde o acesso como num encerramento (BR-05), tanto aos dados novos quanto
  aos compartilhados, e pode renovar sozinho por até 30 dias. Depois
  disso, o vínculo se encerra e só volta por convite novo e novo consentimento.
- **FR-65** — No aceite do convite de personal (troca ou primeiro vínculo), o
  cliente escolhe se o personal vê as sessões e os recordes anteriores ao vínculo.
  A escolha entra no termo de consentimento. "Compartilhar" inclui as sessões da
  ficha própria e das fichas de outros personais; sem compartilhar, o personal vê
  só o que for registrado a partir do dia do aceite. Os vínculos de antes da
  escolha contam como compartilhados (decisão do Tito em 01/12/2026, DEV-0228 e
  DEV-0291).

### 9.5 Avaliação corporal (dono: cliente; registrada por cliente ou profissional)
- **FR-14** — Registro de peso e circunferências (pescoço, tórax, cintura,
  abdômen, quadril, braço, antebraço, coxa, panturrilha) por data.
- **FR-15** — Cada avaliação tem um tipo: **presencial** (feita pelo
  profissional) ou **online/autoaferida** (feita pelo cliente).
- **FR-16** — Na avaliação presencial, o profissional pode registrar dobras
  cutâneas, e o sistema calcula o % de gordura pelos protocolos Pollock de 3 e
  de 7 dobras.
- **FR-17** — Na avaliação online, o sistema estima o % de gordura pela
  fórmula da Marinha dos EUA (circunferências + altura) e o app guia o cliente
  em como medir cada circunferência.
- **FR-18** — % de gordura de bioimpedância pode ser informado manualmente,
  marcado como tal.
- **FR-19** — Os gráficos de evolução indicam a origem de cada ponto
  (presencial, online, bioimpedância), porque os métodos não são diretamente
  comparáveis.
- **FR-20** — Fotos de evolução com poses padronizadas (frente, lado, costas)
  por data, com comparativo lado a lado entre duas datas.
- **FR-21** — Altura registrada no perfil e atualizável.

### 9.6 Lado personal — exercícios
- **FR-22** — Base de exercícios com nome, grupos musculares, equipamento,
  instruções e vídeo ou animação de execução.
- **FR-23** — Busca e filtro por nome, grupo muscular e equipamento.
- **FR-24** — O personal cadastra exercícios próprios com link de vídeo,
  visíveis só para ele.

### 9.7 Lado personal — ficha do aluno e restrições
- **FR-25** — O personal vê o perfil, o perfil de saúde e o histórico de
  avaliações do aluno vinculado.
- **FR-26** — O personal registra restrições de mobilidade do aluno (região do
  corpo + descrição), visíveis só no lado personal e para o próprio aluno.
- **FR-27** — Ao incluir na ficha um exercício que envolve uma região
  restrita, o sistema **alerta** o personal, que pode manter o exercício
  (PREMISSA: alerta e não bloqueio — o personal é o responsável técnico).

### 9.8 Lado personal — ficha de treino
- **FR-28** — O personal monta uma ficha com N divisões nomeadas em sequência
  (A, AB, ABC, ABCD, ABCDE…).
- **FR-29** — As divisões giram em ordem (A→B→C→A…), sem dia da semana fixo.
  O app mostra ao aluno qual é o próximo treino.
- **FR-30** — Cada exercício na divisão tem: séries, repetições (número ou
  faixa, ex.: 8–12), carga sugerida, descanso, observação e técnica opcional
  (bi-set, tri-set, drop-set, rest-pause).
- **FR-31** — Cada exercício pode ter exercícios alternativos (ex.: máquina
  ocupada).
- **FR-32** — A ficha tem data de início e validade em semanas. O personal vê
  quais fichas estão vencendo.
- **FR-33** — Editar uma ficha publicada gera uma nova versão. O histórico de
  versões e os registros feitos em cada versão são preservados.
- **FR-34** — O aluno tem uma ficha ativa por vez vinda do personal. Uma ficha
  própria (feita pelo cliente) pode coexistir (QUESTÃO-03), mas, com vínculo de
  personal ativo dentro do acompanhamento, fica só para consulta: a ficha que vale é
  a do personal. Encerrado ou vencido o vínculo, a edição volta (decisão do Tito em
  01/12/2026, DEV-0256). O personal não lê a ficha própria; as sessões dela só
  entram na evolução e nos recordes que ele vê quando o cliente compartilha o
  histórico (FR-65).

### 9.9 Lado nutricionista — alimentos
- **FR-35** — Base de alimentos da Tabela TACO com macros (proteína,
  carboidrato, gordura, calorias) por 100 g.
- **FR-36** — A nutricionista cadastra alimentos e receitas próprias, visíveis
  só para ela.
- **FR-37** — Quantidades em gramas ou ml como base, exibindo também a medida
  caseira (colher, unidade, fatia…) quando houver conversão cadastrada.
- **FR-38** — Alimentos podem ter a etiqueta "vegano", com filtro na busca.

### 9.10 Lado nutricionista — ficha do paciente e restrições
- **FR-39** — A nutricionista vê o perfil, o perfil de saúde e o histórico de
  avaliações do paciente vinculado.
- **FR-40** — A nutricionista registra restrições alimentares (alergias,
  intolerâncias) e preferências (ex.: vegano, não gosta de peixe), visíveis só
  no lado nutri e para o próprio paciente.
- **FR-41** — Ao incluir um alimento conflitante com uma alergia ou
  intolerância cadastrada, o sistema alerta a nutricionista
  (PREMISSA: alerta e não bloqueio).

### 9.11 Lado nutricionista — plano alimentar
- **FR-42** — A nutricionista define as refeições do plano com nome, horário
  sugerido e ordem (ex.: café da manhã, pré-treino, almoço).
- **FR-43** — Cada refeição tem uma lista de alimentos com quantidade.
  O sistema calcula os macros da refeição e do dia.
- **FR-44** — Cada alimento pode ter até 2 alternativas (secundária e
  terciária), escolhidas livremente. O sistema mostra a diferença de macros em
  relação ao alimento principal.
- **FR-45** — Observações por refeição e pelo plano.
- **FR-46** — Editar um plano publicado gera uma nova versão, preservando o
  histórico.

### 9.12 Lado cliente — execução
- **FR-47** — O cliente vê a ficha ativa, o próximo treino da sequência e o
  vídeo de cada exercício.
- **FR-48** — O cliente registra o treino **por série**: carga e repetições
  reais, pré-preenchidas com o prescrito ou com o último treino.
- **FR-49** — O cliente pode trocar um exercício por uma alternativa prevista
  e pode registrar um comentário ou sensação no treino.
- **FR-50** — O cliente vê as refeições do dia e marca cada uma como
  **feita, parcial ou não feita**, indicando qual alternativa usou.
- **FR-51** — O cliente pode registrar um desvio (texto livre) e anexar foto
  opcional do prato.
- **FR-52** — Sem profissional, o cliente pode montar a própria ficha
  (mesma estrutura de divisões) e registrar treinos.

### 9.13 Recordes pessoais
- **FR-53** — O sistema detecta recordes automaticamente a partir das séries
  registradas: maior carga e maior 1RM estimado por exercício.
- **FR-54** — O cliente pode lançar recordes manuais, marcados como tal.
- **FR-55** — O personal vinculado vê os recordes do aluno.

### 9.14 Evolução e acompanhamento
- **FR-56** — Para o personal: aderência (treinos feitos vs. esperados no
  período), evolução de carga e volume por exercício, recordes, evolução
  corporal.
- **FR-57** — Para a nutricionista: aderência (refeições feitas vs.
  prescritas), quais alternativas o paciente mais usa, desvios, evolução
  corporal.
- **FR-58** — Para o cliente: seu histórico de treinos, cargas, recordes,
  aderência à dieta, peso, medidas, % de gordura e fotos.
- **FR-59** — O profissional tem uma lista de clientes com sinalização de quem
  está sem registrar atividade há X dias (substitui as notificações push no
  MVP).

### 9.15 Dados de saúde (E15)

Decisões do Tito em 29/11/2026 (DEV-0204) e no refinamento de 08/12/2026, quando o E15 saiu do pós-MVP. A arquitetura
está no [ADR-019](adr/ADR-019-dados-de-saude.md).

- **FR-66** — O cliente conecta o app de saúde do aparelho (Apple Saúde no iPhone, Health Connect no Android), e o
  app lê passos, distância, calorias ativas, atividades (tipo e duração), sono (duração e estágios) e frequência
  cardíaca (média, mínima, máxima e repouso). Nada é escrito no app de saúde. Só com o celular vêm passos e
  distância; sono e coração dependem de relógio, e as telas mostram o que houver, sem buraco.
- **FR-67** — O FitHub guarda só o total de cada dia por métrica, nunca cada amostra. A primeira conexão traz os
  últimos 30 dias; depois, cada sincronização relê os últimos 7, para refletir o que o cliente apagou no app de
  saúde. Ela acontece ao abrir o app (no máximo a cada 15 minutos) e pelo botão de atualizar, sem segundo plano.
- **FR-68** — O cliente dá um aceite dos dados de saúde por profissional vinculado, com termo de versão própria. O
  aceite começa desligado em todo vínculo novo, e o cliente o liga ou desliga a qualquer hora sem encerrar o vínculo.
  O encerramento do vínculo desliga o aceite. No vencimento (FR-64), o profissional perde o acesso porque o vínculo
  deixa de estar ativo; se ele renovar dentro dos 30 dias, o acesso volta com o aceite como o cliente o deixou, porque
  é o mesmo vínculo. Vínculo novo, por convite, começa desligado. Ligado, o aceite cobre todos os totais guardados.
- **FR-69** — O cliente vê todos os seus dados de saúde. O personal com aceite vê os dados de saúde e nada de
  nutrição (BR-03). A nutricionista com aceite vê os totais do dia (passos, calorias ativas e sono) e o peso; ela não vê
  as sessões de atividade nem a frequência cardíaca (BR-17). A adesão à dieta e a proteína estimada são dados do
  nutrition e pedem só o vínculo ativo, sem o aceite (decisão do Tito em 13/12/2026, DEV-0325, ADR-019 item 7).
- **FR-70** — A proteína do dia é estimada pelas refeições que o cliente marca como feitas, com os valores do plano
  alimentar: a parcial conta meia porção, e a alternativa escolhida vale a proteína dela. Refeição sem marcação ou
  livre, fora do plano, não conta. A tela mostra o número como estimativa.
- **FR-71** — Quatro avisos por regra fixa, sem IA (NON-GOAL-03), comparam o cliente com a média das 4 semanas
  anteriores dele mesmo: sono abaixo do normal, atividade abaixo do normal, frequência cardíaca de repouso alta e
  dados parados. Com menos de 14 dias de dado, só o de dados parados vale. A nutricionista não recebe o de coração.
- **FR-72** — No plano grátis, o cliente vê só a última semana. O Plus e o acompanhado veem a semana, o mês e as 12
  semanas. No app, o que é do Plus aparece como "Disponível no Plus", sem preço nem link (seção 9.2). A leitura do
  profissional segue o plano do cliente; como o cliente com vínculo ativo é acompanhado (FR-61), na prática o
  profissional vê os três períodos. Os avisos do FR-71 são do Plus (decisão do Tito em 13/12/2026, DEV-0344): no
  grátis, a lista de avisos vem vazia, para o cliente e para o profissional; o acompanhado os recebe.
- **FR-73** — Telas: no app, o cartão "Seu dia" no Hoje (passos, sono, calorias ativas, FC de repouso, o aviso e a
  última sincronização) e o painel "Saúde" na Evolução (gráficos, atividades, FC de repouso, o bloco "Cruzando com o
  FitHub" com treinos feitos, dieta seguida, proteína estimada e peso, e o bloco "Quem vê", que leva aos aceites). Na
  web, o painel de saúde na evolução do cliente, um para o personal e outro para a nutricionista, cada um com o que
  ele pode ver.

### 9.16 Painel de admin (E20)

Refinamento da DEV-0245 com o Tito em 08/12/2026. A arquitetura está no [ADR-021](adr/ADR-021-painel-de-admin.md).

- **FR-74** — O painel de admin é a área `/admin` da web, só para quem tem o papel `admin` do Keycloak. O papel é dado
  à mão (roteiro no `infra/README.md`), e o login de quem o tem exige o segundo fator (OTP por aplicativo
  autenticador): sem ele configurado, o próprio login manda configurar. Quem não tem o papel não vê o item no menu, e o
  endereço se passa por inexistente.
- **FR-75** — O admin vê conta, plano, assinatura, pagamentos, vínculo e números agregados. Ele **nunca** vê dado de
  saúde: fotos, medidas, avaliações, perfil de saúde, treino, dieta, refeições e os dados do app Saúde (seção 9.15).
  Número do negócio é sempre contagem ou soma, sem linha de pessoa.
- **FR-76** — Toda ação do admin fica auditada no serviço que a executa: quem fez, quando, o quê, em quem e o valor
  anterior e o novo, quando houver. As consultas com dado pessoal (a busca de contas, o detalhe de uma conta e a lista
  de usuários) também ficam registradas, com quem viu, qual conta e quando. A conferência do registro (FR-60) é a primeira ação auditada.
- **FR-77** — A primeira versão tem, além da conferência do registro: os números do negócio (DEV-0329), a busca e o
  detalhe da conta (DEV-0330), a lista de usuários (DEV-0354), a edição dos números dos planos sem reiniciar (DEV-0331 e
  DEV-0332), o Plus de cortesia (DEV-0333), o bloqueio de conta (DEV-0334) e o reenvio de convite (DEV-0364). O Plus
  de cortesia, o bloqueio e o reenvio pedem um motivo, que entra na auditoria. O reenvio vale para o convite por e-mail
  ainda pendente: o mesmo convite ganha link e código novos, vale mais 7 dias, e o link anterior deixa de valer. O Plus de cortesia vale até um dia escolhido, de no máximo 12
  meses a partir de hoje, como o Plus em todo o produto e sem cobrança; com o Plus pago, vale o fim mais distante, e
  ela pode ser encerrada antes. O cliente a vê no app e na exportação dos dados dele, com o motivo. Bloquear não é excluir: a conta bloqueada não entra (o login fica desativado e as sessões abertas são encerradas), vê a mensagem de conta bloqueada com o caminho do suporte, e nenhum dado dela é apagado; o admin não bloqueia a própria conta nem outra conta de admin. Nos números do negócio, **ativo** é quem acessou o app
  ou a web nos últimos 30 dias (decisão do Tito em 14/12/2026), e os pagantes aparecem à parte; as regras de contagem
  (mês, conversão, cancelamento, receita) estão no ADR-021.

---

## 10. Regras de negócio

- **BR-01** — O perfil, o perfil de saúde, as avaliações corporais, as fotos e
  os registros de execução pertencem ao cliente.
- **BR-02** — Um profissional só acessa dados de clientes com vínculo ativo e
  consentimento dado.
- **BR-03** — O personal **não** vê dados de nutrição (plano, refeições,
  restrições alimentares). A nutricionista **não** vê dados de treino (fichas,
  execuções, restrições de mobilidade, recordes).
- **BR-04** — Ambos os profissionais vinculados veem o perfil, o perfil de
  saúde, as avaliações corporais e as fotos (dados compartilhados por
  consentimento).
- **BR-05** — Ao encerrar o vínculo, ou quando ele vence (FR-64), o profissional
  perde acesso imediato a qualquer dado novo do cliente e aos dados compartilhados. Ele mantém apenas
  as prescrições que ele mesmo criou.
- **BR-06** — O cliente mantém todo o histórico após o fim de qualquer vínculo,
  incluindo as prescrições recebidas (somente leitura). No grátis, as fotos seguem
  a exceção da BR-16; em qualquer plano, os totais de saúde seguem a guarda de 13
  meses da BR-18.
- **BR-07** — Máximo de 1 personal e 1 nutricionista ativos por cliente.
  Para trocar, o vínculo atual é encerrado, no mesmo passo do aceite do novo
  (FR-13).
- **BR-08** — Registros de execução (séries, refeições) podem ser corrigidos
  pelo cliente no mesmo dia (QUESTÃO-04); depois disso ficam imutáveis.
- **BR-09** — Uma prescrição publicada nunca é sobrescrita: editar gera nova
  versão; os registros apontam para a versão que estava ativa.
- **BR-10** — Um treino ou plano tem que ter pelo menos um exercício ou uma
  refeição com pelo menos um alimento para ser publicado.
- **BR-11** — Restrições de mobilidade e alimentares geram alerta, não
  bloqueio (PREMISSA).
- **BR-12** — O % de gordura sempre carrega o método de origem; métodos
  diferentes não são misturados numa mesma linha de gráfico sem indicação.
- **BR-13** — Exercícios e alimentos próprios de um profissional são visíveis
  apenas para ele e para os clientes que receberam prescrições com eles.
- **BR-14** — Profissional sem assinatura ativa, acima do limite de clientes do
  plano ou no Início sem o registro conferido não cria nem edita prescrições. O
  que já foi entregue continua visível para o cliente.
- **BR-15** — Cliente menor de idade não usa o app no MVP: o perfil exige 18 anos
  ou mais (QUESTÃO-05).
- **BR-16** — O plano do cliente limita o que ele cria de novo e as análises,
  nunca o acesso nem a exportação do que já é dele (FR-62). A lista completa dos
  registros fica visível em qualquer plano. As exceções são duas: as fotos (de
  evolução e do prato) de quem está no grátis e não entra no app há 6 meses, que
  são apagadas com aviso por e-mail 30 dias antes e o link para exportar
  (ADR-012, item 7; DEV-0238); e os totais diários de saúde, apagados 13 meses
  depois do dia a que se referem, em qualquer plano (BR-18, ADR-019, item 9).
- **BR-17** — Dados de saúde (seção 9.15): o profissional só os vê com vínculo ativo e o aceite dos dados de saúde
  ligado para ele (FR-68), além do consentimento do vínculo. O personal vê os dados de saúde; a nutricionista só os
  totais do dia (passos, calorias ativas e sono). O corte é feito pelo serviço, não pela tela.
- **BR-18** — Os dados de saúde são do cliente (BR-01), mas, por serem sensíveis e só existirem para as telas da
  seção 9.15, os totais diários são guardados por 13 meses e depois apagados (ADR-019, item 9). Eles não vão para
  publicidade, não são vendidos e não entram em métricas de produto.

---

## 11. Requisitos não funcionais

- **NFR-01 (Privacidade/LGPD)** — Consentimento registrado com data, escopo e
  versão do termo. O cliente consegue exportar e excluir seus dados.
- **NFR-02 (Segurança)** — Fotos e dados de saúde armazenados com acesso
  restrito, servidos apenas por link temporário e nunca públicos.
- **NFR-03 (Auditoria)** — Acessos de profissionais a dados sensíveis do
  cliente são registrados.
- **NFR-04 (Disponibilidade dos dados)** — Backups diários do banco, com
  restauração testada.
- **NFR-05 (Usabilidade)** — Registrar uma série no app deve exigir no máximo
  um toque quando o cliente repete o prescrito.
- **NFR-06 (Independência)** — Falha no lado de nutrição não pode impedir o
  uso do lado de treino, e vice-versa.
- **NFR-07 (Idioma)** — Interface em pt-BR, com textos preparados para
  internacionalização futura.

---

## 12. Fluxos principais

### Publicar ficha de treino
1. Personal abre o aluno vinculado.
2. Cria uma ficha, define as divisões (ex.: ABC) e a validade.
3. Adiciona exercícios a cada divisão a partir da base, com prescrição.
4. Sistema alerta se algum exercício envolve uma região restrita.
5. Personal publica; o aluno passa a ver a ficha no app.

### Registrar treino
1. Cliente abre o app e vê "Próximo: Treino B".
2. Para cada exercício, confirma ou ajusta carga e reps de cada série.
3. Finaliza o treino; a sequência avança para o Treino C.
4. Sistema atualiza recordes, se houver.

### Publicar plano alimentar
1. Nutricionista abre o paciente vinculado.
2. Cria as refeições e adiciona alimentos com quantidade.
3. Define alternativas por alimento; vê a diferença de macros.
4. Sistema alerta conflitos com alergias e intolerâncias.
5. Publica; o paciente vê as refeições do dia no app.

### Avaliação online
1. Cliente (ou profissional pedindo ao cliente) inicia uma avaliação online.
2. App guia a medição de cada circunferência e as fotos padronizadas.
3. Sistema calcula o % de gordura estimado e registra como "online".
4. Profissionais vinculados veem a nova avaliação.

---

## 13. Fluxos alternativos

- Convite enviado para e-mail sem conta → cliente cria a conta pelo link, com
  o e-mail já preenchido, e o vínculo é aceito em seguida.
- Cliente já tem um personal ativo e recebe convite de outro → o app oferece
  encerrar o atual e aceitar o novo num passo só.
- Data do acompanhamento passa sem renovação → o vínculo vence; o profissional
  pode renovar por 30 dias, depois o vínculo se encerra.
- Cliente recusa o consentimento → vínculo não é criado.
- Ficha vencida → aluno continua vendo e registrando; personal vê o aviso de
  vencimento.
- Exercício indisponível → cliente usa a alternativa prevista.
- Cliente não faz a refeição → marca "não feita", opcionalmente com desvio.
- Assinatura do profissional vence, ou ele passa do limite do plano →
  prescrições existentes seguem visíveis; criação bloqueada.
- Cliente perde o vínculo → ganha 30 dias de Plus e depois volta ao grátis,
  sem perder nada do que já tem.

---

## 14. Casos de borda

| Cenário | Comportamento esperado |
|---|---|
| Ficha editada no meio da semana | Registros já feitos ficam ligados à versão anterior; próximos usam a nova |
| Cliente registra treino sem internet | Fora do MVP (sem offline); o app avisa que não há conexão e não perde o que já foi digitado na tela |
| Registro duplicado (toque duplo) | Não gera dois registros |
| Vínculo encerrado enquanto o profissional está com a ficha aberta | Próxima ação do profissional é negada |
| Exercício próprio do personal usado em ficha e depois o vínculo acaba | Cliente continua vendo o exercício nas fichas antigas |
| Medidas incompletas na avaliação online | Registra o que foi informado; % de gordura não é calculado sem as medidas necessárias |
| Peso registrado pelo cliente e pelo profissional no mesmo dia | Ambos ficam, com autor e tipo identificados |
| Cliente exclui a conta | Dados excluídos ou anonimizados conforme política de retenção (QUESTÃO-06) |
| Base de exercícios externa muda ou sai do ar | Exercícios já importados continuam funcionando (cópia local) |
| Cliente sem relógio | O app de saúde só tem passos e distância; as telas mostram esses dois e dizem que sono e coração aparecem quando houver dado |
| Cliente apaga um dado no app de saúde | Some do FitHub na próxima sincronização, se o dia estiver entre os 7 relidos |
| Cliente sincroniza de dois aparelhos | O último envio do dia vale |
| Cliente desliga o aceite com o painel do profissional aberto | A próxima leitura do profissional é negada |

---

## 15. Escopo

### No MVP
- Conta, login (e-mail e Google) e recuperação de senha
- Planos do profissional por faixa de clientes ativos e planos do cliente (grátis,
  Plus e acompanhado), seção 9.2
- Vínculo com data de renovação e troca de profissional em um passo
- Perfil e perfil de saúde do cliente
- Vínculo por convite com consentimento e encerramento
- Avaliação corporal presencial (dobras, Pollock) e online (Marinha dos EUA),
  peso, circunferências e fotos padronizadas
- Lado personal: base de exercícios, exercícios próprios, restrições de
  mobilidade, ficha em divisões com versões
- Lado nutri: base TACO, alimentos próprios, restrições e preferências, plano
  com alternativas e versões
- Lado cliente: ficha e dieta do dia, registro por série, registro de
  refeições, ficha própria, recordes
- Telas de evolução para os três lados e sinalização de clientes inativos
- Exportação e exclusão dos dados do cliente (LGPD)
- Dados de saúde lidos do app de saúde do aparelho, com aceite por profissional (E15, seção 9.15; desenvolvido agora,
  testado no iPhone quando houver a conta Apple Developer)
- Painel de admin: números do negócio, contas, planos e ações de suporte, sem dado de saúde (E20, seção 9.16)

### Fora do MVP
- Academias com vários personais
- Notificações push e lembretes
- Chat
- IA
- Integração direta com wearables e balanças (o E15 lê o app de saúde do aparelho)
- Offline
- Marketplace
- Dieta para cliente sem nutricionista
- Outros idiomas

---

## 16. Dependências

| Dependência | Impacto |
|---|---|
| Base externa de exercícios com vídeo/animação (ex.: ExerciseDB) | Sem ela, o personal começa com a base vazia. Licença e custo precisam ser validados (QUESTÃO-07) |
| Tabela TACO | Base de alimentos da nutri. Pública, precisa de importação e de conversões caseiras |
| Login com Google | Necessário para FR-01 |
| Meio de pagamento recorrente (Asaas) | Necessário para os planos do profissional e o Plus do cliente (seção 9.2); a conta de produção pede CNPJ e conta bancária |
| Consulta pública dos conselhos (CFN e CREFs) | Conferência manual do registro para o plano Início (FR-60); não há API oficial |
| Lojas de aplicativo (Apple/Google) | Publicação do app do cliente; contas de desenvolvedor e revisão das lojas |
| Envio de e-mail | Convites e recuperação de senha |
| Apple Saúde (HealthKit) e Health Connect | Leitura dos dados de saúde (E15). Só funcionam dentro do app, num development build; a Apple revisa o uso do HealthKit, e o Google Play pede a declaração das permissões. O teste no iPhone exige a conta Apple Developer (DEV-0112) |

---

## 17. Premissas

- **PREMISSA-01** — Profissionais autônomos pagariam uma assinatura mensal por
  essa ferramenta.
- **PREMISSA-02** — O cliente aceita registrar o treino série a série se o
  pré-preenchimento deixar isso rápido.
- **PREMISSA-03** — Alertas (e não bloqueios) são suficientes para restrições,
  porque o profissional é o responsável técnico.
- **PREMISSA-04** — 1 personal + 1 nutri ativos por cliente cobre a grande
  maioria dos casos.
- **PREMISSA-05** — A fórmula da Marinha dos EUA é aceita pelas nutricionistas
  como estimativa no atendimento online.
- **PREMISSA-06** — Clientes sem profissional pagam R$ 14,90/mês pelo Plus para
  manter o histórico completo, as fotos e as medidas.
- **PREMISSA-07** — R$ 49,90 e R$ 99,90 estão na faixa que personais e
  nutricionistas brasileiros pagam por ferramentas parecidas (pesquisa de
  30/11/2026: MFIT R$ 39,90 ilimitado, Dietbox R$ 74,90 a R$ 91,90).

---

## 18. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| Profissional não vê valor suficiente para pagar | Modelo de receita falha | Validar com profissionais reais antes e durante o MVP; plano Início grátis |
| Cliente não registra (abandono do app) | Profissional não vê aderência e perde interesse | Registro com um toque, pré-preenchimento, sinalização de inatividade |
| Licença ou custo da base de exercícios | Base vazia ou custo inesperado | Validar licença antes de integrar; permitir exercícios próprios desde o início |
| Vazamento de dados sensíveis (fotos, saúde) | Dano legal e de reputação | Storage privado, links temporários, auditoria, consentimento granular |
| Escopo grande para um dev solo | MVP não sai | Entregar por épicos demonstráveis; cortar o que não valida a hipótese |
| Complexidade operacional dos microsserviços | Lentidão no desenvolvimento | Infraestrutura simples (ver ENGENHARIA.md), serviços pequenos, automação desde o início |
| Revisão das lojas de app | Atraso no lançamento | Iniciar publicação cedo (beta fechado) |
| Conta falsa de profissional no Início para dar o Plus a outra conta | Plus de graça e base suja | O Início só libera com o registro conferido (FR-60) |
| Regras das lojas sobre venda fora delas | App recusado ou removido | O Plus é vendido só na web, e o app não mostra preço nem link (seção 9.2) |
| Vínculo "zumbi" (ninguém encerra) | Ex-profissional vê dados novos de saúde | Data de renovação com vencimento (FR-63, FR-64) |
| Revisão do HealthKit ou do Health Connect recusa o app | Dados de saúde fora das lojas | Só leitura, texto claro do que é lido e de quem vê, nenhum uso fora da finalidade e o roteiro das lojas (DEV-0328) |
| Profissional vê dado de saúde que o cliente não quis mostrar | Quebra de confiança e da LGPD | Aceite por profissional, desligado por padrão, cortado pelo serviço e auditado (BR-17) |

---

## 19. Métricas de sucesso

Metas numéricas **a definir** com base nos primeiros profissionais.

| Métrica | O que mede |
|---|---|
| Profissionais pagantes | Validação do modelo de receita (GOAL-06) |
| Conversão para plano pago | Valor percebido pelo profissional |
| Clientes ativos por profissional | Uso real da ferramenta |
| % de clientes vinculados que registram ao menos um treino ou refeição por semana | Engajamento do cliente (GOAL-02, GOAL-03) |
| Prescrições publicadas por profissional por mês | Uso do lado profissional (GOAL-01) |
| Retenção mensal de profissionais | Saúde do negócio |
| Clientes que mantêm uso após o fim de um vínculo | Valor do histórico próprio (GOAL-05) |
| Clientes Plus pagantes e conversão dos 30 dias de Plus | Valor do modo sozinho (GOAL-07) |

**Como cada métrica é medida (DEV-0113).** Os números são agregados por tipo de profissional, sem dado de pessoa. Cada
serviço recalcula os seus a cada 5 minutos, e eles aparecem no painel "FitHub — Métricas de sucesso" do Grafana
(ADR-013).

- **Profissionais pagantes:** profissionais com o período pago valendo. Hoje o mesmo número mostra quem está em teste e
  quem expirou. Com os planos da DEV-0230, que tiram o teste, passa a mostrar quem está no Início, no Profissional e no
  Ilimitado.
- **Clientes ativos por profissional:** vínculos ativos divididos pelos profissionais que têm ao menos um vínculo
  ativo, por tipo.
- **Engajamento semanal:** entre os clientes com vínculo ativo, a fração que registrou ao menos um treino iniciado
  (com o personal) ou uma refeição feita ou parcial (com a nutricionista; a pulada não conta) nos últimos 7 dias.
  - A taxa sai separada por área, porque treino e refeição ficam em bancos diferentes.
  - A união "treino ou refeição" não é calculada.
- **Prescrições publicadas por profissional por mês:** versões de ficha e de plano alimentar publicadas nos últimos 30
  dias, divididas pelos profissionais que publicaram. A ficha que o próprio cliente monta não conta.
- **Uso depois do fim de um vínculo:** clientes sem vínculo ativo, com um vínculo encerrado, que registraram treino
  ou refeição depois do fim do último vínculo, nos últimos 30 dias.
- **Conversão para plano pago (DEV-0100, DEV-0247):** entre os profissionais cadastrados, todos começando no Início
  desde a DEV-0230, a fração com ao menos uma cobrança confirmada (que assinou o Profissional ou o Ilimitado).
- **Retenção mensal (DEV-0100):** entre os profissionais com cobrança confirmada que vence no mês passado, a fração que
  também tem cobrança confirmada que vence neste mês (meses de São Paulo).

---

## 20. Critérios de aceitação (MVP)

```gherkin
Dado um personal com assinatura ativa e um aluno vinculado
Quando o personal publica uma ficha ABC
Então o aluno vê "Próximo: Treino A" no app

Dado um aluno que concluiu o Treino A
Quando ele abre o app novamente
Então o próximo treino exibido é o Treino B

Dado um aluno registrando um exercício prescrito com 3x10 a 40 kg
Quando ele confirma a série sem alterar
Então a série é registrada com 10 reps e 40 kg

Dado um aluno com restrição de joelho
Quando o personal adiciona um agachamento à ficha
Então o sistema exibe um alerta e permite manter o exercício

Dado um paciente com intolerância à lactose cadastrada
Quando a nutricionista adiciona leite integral a uma refeição
Então o sistema exibe um alerta

Dado um alimento principal com uma alternativa
Quando a nutricionista visualiza a alternativa
Então vê a diferença de proteína, carboidrato, gordura e calorias

Dado um cliente vinculado a um personal e a uma nutricionista
Quando o personal acessa os dados do cliente
Então não vê plano alimentar, refeições nem restrições alimentares

Dado um cliente que encerra o vínculo com o personal
Quando o personal tenta acessar as avaliações do cliente
Então o acesso é negado
E o personal ainda vê as fichas que ele mesmo criou

Dado um cliente com vínculo encerrado
Quando ele abre seu histórico
Então vê todos os treinos registrados e as fichas recebidas

Dado um cliente com personal ativo
Quando recebe convite de outro personal
Então não consegue aceitar sem encerrar o vínculo atual

Dado uma avaliação online com pescoço, cintura, quadril e altura informados
Quando a avaliação é salva
Então o % de gordura estimado é calculado e marcado como "online"

Dado um aluno que registrou 100 kg x 5 no supino, acima do recorde anterior
Quando o treino é finalizado
Então um novo recorde de supino é registrado
```

---

## 21. Questões em aberto

- ~~**QUESTÃO-01**~~ — **Decidida pelo Tito em 26/11/2026** (DEV-0098) e **revista
  por ele em 30/11/2026**: planos do profissional por faixa de clientes ativos
  (Início grátis até 3, R$ 49,90 até 15 e R$ 99,90 ilimitado), planos do cliente
  (grátis, Plus de R$ 14,90/mês ou R$ 119,90/ano e acompanhado), Asaas com cartão
  recorrente e o Plus vendido só pela web. O lançamento já cobra. Detalhes na seção 9.2.
- ~~**QUESTÃO-02**~~ — **Decidida pelo Tito em 22/11/2026:** sim, a mesma
  conta pode ser profissional e cliente.
- ~~**QUESTÃO-03**~~ — **Decidida pelo Tito em 26/11/2026:** a ficha própria do
  cliente coexiste com a do personal e é invisível ao personal (decisão provisória
  da DEV-0069 confirmada). Desde 01/12/2026 (DEV-0256), com personal ativo, ela fica
  só para consulta. Também em 01/12/2026, o Tito decidiu que as sessões dela entram
  no histórico que o cliente compartilha com o personal (FR-65); a ficha em si
  continua invisível a ele.
- ~~**QUESTÃO-04**~~ — **Decidida pelo Tito em 26/11/2026:** o cliente corrige
  o registro de treino ou de refeição até o fim do dia (America/Sao_Paulo);
  depois ele fica imutável.
- ~~**QUESTÃO-05**~~ — **Decidida pelo Tito em 26/11/2026:** no MVP, o perfil
  do cliente exige 18 anos ou mais. Liberar menores exige o consentimento do
  responsável (LGPD, art. 14) e fica para depois do MVP.
- ~~**QUESTÃO-06**~~ — **Decidida pelo Agent na ausência do Tito, para revisão
  (DEV-0107, [ADR-012](adr/ADR-012-retencao-e-exclusao.md)):** o que é do
  cliente é apagado de vez em todos os serviços, sem carência; as prescrições
  ficam com o profissional, sem nada que identifique o cliente; backups e logs
  expiram em 30 dias e a auditoria de acesso fica 6 meses.
- ~~**QUESTÃO-07**~~ — **Decidida pelo Agent na ausência do Tito, para revisão
  (DEV-0052, [ADR-010](adr/ADR-010-base-de-exercicios.md)):** base inicial do
  wger (gratuita, Creative Commons por exercício, com atribuição), mídia só com
  licença explícita e vídeo principalmente pela URL do personal. Fontes pagas com
  vídeo ficam para decisão de custo do Tito.
- ~~**QUESTÃO-08**~~ — **Decidida pelo Tito em 22/11/2026:** só declarado
  no MVP, com o formato validado e uma situação (`DECLARED`) gravada para
  permitir verificação futura. O formato exato (número de 1 a 6 dígitos, UF e,
  no CREF, categoria G ou P) foi decisão do Agent na ausência do Tito, para
  revisão (DEV-0029). Em 30/11/2026 o Tito decidiu que o plano Início exige o
  registro conferido por um admin (FR-60).
- ~~**QUESTÃO-09**~~ — **Decidida pelo Tito em 26/11/2026:** sim, o cliente vê
  as restrições que o profissional registrou sobre ele (com o termo v2 da
  DEV-0160, que as inclui no consentimento).
- ~~**QUESTÃO-10**~~ — **Decidida pelo Tito em 26/11/2026:** o cliente aparece
  como inativo depois de 7 dias sem registro, e o profissional ajusta de 1 a 60
  dias na tela.
- ~~**QUESTÃO-11**~~ — **Decidida pelo Tito em 07/12/2026 (DEV-0238):** as fotos
  de evolução e do prato de quem está no grátis e não entra no app há 6 meses são
  apagadas, com aviso por e-mail 30 dias antes e o link para exportar; só as fotos
  saem (ADR-012, item 7).
