import { Link } from 'react-router-dom'
import {
  Clock, BookOpen, Upload, Map, BarChart2, CloudOff, Search,
} from 'lucide-react'
import Marca from '../components/Marca'
import { APP_VERSION } from '../version'

/**
 * Página pública da raiz, para quem ainda não entrou.
 *
 * Não faz UMA chamada à API, de propósito: nada aqui sai do banco de usuários,
 * nem agregado ("X voos registrados", "Y pilotos"). É página de visitante e
 * fica fora de qualquer rota autenticada.
 *
 * Quem já tem sessão nunca chega aqui — o portão de acesso manda direto para o
 * Dashboard.
 */

/*
 * As telas mostradas na moldura de celular.
 *
 * As capturas saem de um banco de DEMONSTRAÇÃO, com voos, matrículas e
 * aeronaves inventados para esta página. Nenhum dado de piloto real aparece
 * aqui -- esta é uma página pública, e o logbook de alguém não é material de
 * divulgação.
 */
const TELAS = [
  {
    src: '/landing/dashboard.jpg',
    titulo: 'Suas horas, na abertura',
    alt: 'Tela inicial do app num celular: o total de horas em destaque, as horas '
       + 'do ano com um gráfico por mês, quantos aeroportos e rotas, e os voos mais recentes.',
  },
  {
    src: '/landing/logbook.jpg',
    titulo: 'O logbook, mês a mês',
    alt: 'Tela do logbook num celular: os voos agrupados por mês, cada grupo com o '
       + 'total de horas, e cada voo com rota, cidades, duração e aeronave.',
  },
  {
    src: '/landing/mapa.jpg',
    titulo: 'Onde você já esteve',
    alt: 'Tela do mapa num celular: o mapa do Brasil ocupando a tela inteira, com as '
       + 'rotas voadas desenhadas entre os aeródromos.',
  },
]

const RECURSOS = [
  {
    Icon: Clock,
    titulo: 'Registro rápido',
    texto: 'Data, rota, aeronave e horários em Zulu. O tempo de voo é calculado ' +
           'sozinho, inclusive quando o voo cruza a meia-noite.',
  },
  {
    Icon: BookOpen,
    titulo: 'Logbook completo',
    texto: 'Filtre por período, aeródromo ou aeronave, ordene por qualquer coluna ' +
           'e exporte em CSV ou PDF quando precisar apresentar.',
  },
  {
    Icon: Upload,
    titulo: 'Importe o que já tem',
    texto: 'Traga seu histórico de uma planilha em CSV. Você confere linha a linha ' +
           'antes de gravar, e voos repetidos são identificados.',
  },
  {
    Icon: Map,
    titulo: 'Mapa das suas rotas',
    texto: 'Todas as pernas voadas desenhadas sobre o mapa, com filtro por período.',
  },
  {
    Icon: BarChart2,
    titulo: 'Estatísticas e retrospectiva',
    texto: 'Horas por mês, por ano e por aeronave, aeródromos mais visitados e um ' +
           'retrospecto do seu ano.',
  },
  {
    Icon: CloudOff,
    titulo: 'Consulta sem internet',
    texto: 'Instale no celular e abra em qualquer lugar: o app mostra os dados já ' +
           'carregados mesmo sem sinal. Para registrar um voo, é preciso conexão.',
  },
]

/*
 * Moldura de celular em volta de uma captura.
 *
 * Desenhada em CSS, não recortada na imagem: assim a captura continua sendo a
 * tela pura (375x812 de verdade), e a moldura acompanha o tema sem precisar
 * reexportar PNG nenhum quando as cores mudarem.
 *
 * `aspect-[375/812]` prende a proporção do aparelho, então a imagem nunca
 * estica -- e a altura não depende de a imagem ter carregado, o que evita a
 * página pular enquanto rola.
 *
 * Sem ilha de câmera: a borda arredondada já diz que é um celular, e a ilha
 * caía sobre o conteúdo das três telas -- no mapa, que sangra até o topo,
 * em cima da etiqueta "Mapa de Rotas".
 */
function MolduraDeCelular({ src, alt, titulo }) {
  return (
    <figure className="shrink-0 w-[232px] sm:w-auto snap-center">
      <div className="relative rounded-[2rem] border-[6px] border-slate-700/80 bg-slate-900
                      shadow-2xl shadow-black/50 overflow-hidden aspect-[375/812]">
        <img
          src={src}
          alt={alt}
          /* `loading="lazy"`: as tres telas somam ~110 KB e ficam abaixo da
             dobra, entao nao disputam banda com o primeiro desenho da pagina. */
          loading="lazy"
          decoding="async"
          width={375}
          height={812}
          className="w-full h-full object-cover object-top"
        />
      </div>
      <figcaption className="text-center text-sm text-slate-400 mt-4">{titulo}</figcaption>
    </figure>
  )
}

function BotaoPrimario({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700
                 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors"
    >
      {children}
    </Link>
  )
}

function BotaoSecundario({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center bg-white/5 hover:bg-white/10
                 border border-white/10 text-slate-300 hover:text-white text-sm font-medium
                 px-5 py-2.5 rounded-lg transition-colors"
    >
      {children}
    </Link>
  )
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-surface-sunken text-slate-300">
      {/* Topo */}
      <header className="border-b border-white/5">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <Marca tamanho="medio" />
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm text-slate-400 hover:text-white transition-colors">
              Entrar
            </Link>
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
          </div>
        </div>
      </header>

      <main>
        {/* Herói */}
        <section className="max-w-5xl mx-auto px-5 pt-16 pb-14 sm:pt-24 sm:pb-20 text-center">
          <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight">
            Seu diário de bordo, organizado.
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto">
            Registre voos, acompanhe suas horas e veja para onde você já voou — num app
            feito para a aviação brasileira.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
            <BotaoSecundario to="/login">Já tenho conta</BotaoSecundario>
          </div>
          {/* A ressalva fica aqui, e não escondida no rodapé: está nos Termos, e
              omitir seria vender o app como o que ele não é. */}
          <p className="mt-8 text-xs text-muted-dim max-w-xl mx-auto">
            Ferramenta de apoio. Não substitui o diário de bordo oficial nem
            documentação exigida pela ANAC ou pelo DECEA.
          </p>
        </section>

        {/*
          As telas.

          No celular elas rolam na horizontal com encaixe (`snap`), em vez de
          empilhar: empilhadas, tres molduras de 812px de altura dariam uma
          rolagem enorme antes do primeiro texto. Em telas largas as tres
          aparecem lado a lado.

          `-mx-5 px-5` deixa a rolagem sangrar ate a borda, para nao parecer
          que a terceira tela acabou cortada por engano.
        */}
        <section className="max-w-5xl mx-auto px-5 pb-16 sm:pb-20">
          <h2 className="sr-only">O app por dentro</h2>
          <div className="flex gap-5 overflow-x-auto snap-x snap-mandatory -mx-5 px-5 pb-2
                          sm:grid sm:grid-cols-3 sm:gap-8 sm:overflow-visible sm:mx-0 sm:px-0
                          [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TELAS.map(tela => <MolduraDeCelular key={tela.src} {...tela} />)}
          </div>
          <p className="text-center text-xs text-muted-dim mt-6">
            {/* Dizer que os dados sao de exemplo nao e so honestidade: sem isso,
                alguem pode achar que o app mostra o logbook de outra pessoa. */}
            Telas do app com dados de exemplo.
          </p>
        </section>

        {/* Recursos */}
        <section className="max-w-5xl mx-auto px-5 pb-16">
          <h2 className="text-xl font-semibold text-white mb-6">O que dá para fazer</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RECURSOS.map(({ Icon, titulo, texto }) => (
              <div
                key={titulo}
                className="bg-surface border border-white/10 rounded-xl p-5"
              >
                <Icon className="text-blue-400 mb-3" size={20} />
                <h3 className="text-white font-semibold text-sm">{titulo}</h3>
                <p className="text-sm text-slate-400 mt-2 leading-relaxed">{texto}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Aeródromos */}
        <section className="max-w-5xl mx-auto px-5 pb-16">
          <div className="bg-surface border border-white/10 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-5">
            <Search className="text-amber-400 shrink-0" size={24} />
            <div>
              <h2 className="text-lg font-semibold text-white">Aeródromos do Brasil</h2>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                Os aeródromos brasileiros já vêm prontos — digite o código e o resto se
                preenche, com nome, cidade e coordenadas.
              </p>
            </div>
          </div>
        </section>

        {/* Fechamento */}
        <section className="max-w-5xl mx-auto px-5 pb-20 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Comece pelo próximo voo.
          </h2>
          <div className="mt-6">
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
          </div>
          {/* Sem este aviso a pessoa cria conta, não entra e acha que quebrou. */}
          <p className="mt-5 text-xs text-muted-dim">
            Novas contas passam por aprovação antes da liberação.
          </p>
        </section>
      </main>

      <footer className="border-t border-white/5">
        <div className="max-w-5xl mx-auto px-5 py-6 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-dim">
          <span>Criado por Davi Purim</span>
          <span className="text-slate-700">·</span>
          <Link to="/termos" className="hover:text-slate-400 transition-colors">Termos de Uso</Link>
          <span className="text-slate-700">·</span>
          <Link to="/privacidade" className="hover:text-slate-400 transition-colors">
            Política de Privacidade
          </Link>
          <span className="text-slate-700">·</span>
          <span>v{APP_VERSION}</span>
        </div>
      </footer>
    </div>
  )
}
