import type { Metadata } from "next";
import Link from "next/link";
import { getServerSession } from "next-auth";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, ArrowUpToLine, BadgeCheck, BarChart3, BellRing, ChevronDown, ListChecks, MapPin, MapPinned, MessagesSquare, QrCode, Repeat, ShieldCheck, Sparkles, Ticket } from "lucide-react";
import { FeaturedBadge } from "@/components/MyComponents/FeaturedBadge";
import { FeaturedComparison } from "@/components/MyComponents/featured/FeaturedPreview";
import { OrganizerRequestPanel } from "@/components/MyComponents/organizer/OrganizerRequestPanel";
import { OrganizerVoices } from "@/components/MyComponents/sales/OrganizerVoices";
import { PublicStatsStrip } from "@/components/MyComponents/sales/PublicStatsStrip";
import { RevenueCalculator } from "@/components/MyComponents/sales/RevenueCalculator";
import { SalesCtaLink } from "@/components/MyComponents/sales/SalesCtaLink";
import { SalesHero, type SalesCta } from "@/components/MyComponents/sales/SalesHero";
import { SalesStory } from "@/components/MyComponents/sales/SalesStory";
import { StickyCtaBar } from "@/components/MyComponents/sales/StickyCtaBar";
import { salesPrimaryCta, visiblePublicStats } from "@/components/MyComponents/sales/salesData";
import { authOptions } from "@/lib/auth/options";
import { authPathWithReturn } from "@/lib/authReturn";
import { MAX_FEATURED_ON_TOP, PROMOTION_PACKAGES, formatPromotionAmount } from "@/lib/promotions";
import { getPublicStats } from "@/lib/services/publicStats";
import { listApprovedTestimonials } from "@/lib/services/testimonials";
import { TICKET_FEE_PERCENT } from "@/lib/tickets";
import { Highlight } from "@/components/ui/highlight";

export const metadata: Metadata = {
  title: "Para organizadores",
  description: "Publique eventos grátis no mapa do EventMap, receba inscrições com lotação e lista de espera, venda ingressos por Pix direto na sua conta, faça check-in por QR e acompanhe os resultados.",
};

type Feature = { icon: LucideIcon; title: string; text: string };

/** Only features that exist in the product today. Update this list when a feature ships or is removed. */
const features: Feature[] = [
  { icon: MapPinned, title: "Descoberta no mapa e na agenda", text: "Seu evento aparece no mapa, na busca por região e categoria e na agenda de quem procura o que fazer por perto." },
  { icon: ListChecks, title: "Inscrições com lotação e lista de espera", text: "Defina a capacidade. Quando lota, novas pessoas entram na lista de espera e são promovidas quando surge uma vaga." },
  { icon: QrCode, title: "Check-in por QR com sua equipe", text: "Cada participante tem um QR pessoal. Você e as pessoas da equipe do evento fazem o check-in na entrada pelo celular." },
  { icon: BarChart3, title: "Resultados e funil", text: "Acompanhe visualizações, inscrições, lista de espera e comparecimento por evento na página de resultados." },
  { icon: MessagesSquare, title: "Comunidade e conversa do evento", text: "Avisos, perguntas, enquetes, programação e chat reúnem o público antes, durante e depois do evento." },
  { icon: BellRing, title: "Notificações para o público", text: "Mudanças de data, local ou cancelamento avisam automaticamente quem se inscreveu ou salvou o evento. Quem segue você é avisado quando um novo evento seu é publicado." },
  { icon: Repeat, title: "Edições recorrentes", text: "Crie séries semanais ou mensais e duplique um evento para a próxima edição sem cadastrar tudo de novo." },
  { icon: ShieldCheck, title: "Revisão e eventos verificados", text: "Cada evento passa por uma triagem automática antes de ficar público, e a equipe confere o primeiro evento de cada organizador e os casos suspeitos. Eventos importados de fontes oficiais podem ser reivindicados pelo organizador real." },
];

const steps = [
  { title: "Crie sua conta", text: "O cadastro é gratuito e leva menos de um minuto." },
  { title: "Ative o acesso de organizador", text: "Informe sua produtora ou marca e a cidade e aceite as regras. Com o e-mail confirmado, o acesso é liberado na hora." },
  { title: "Publique e acompanhe", text: "Cadastre o evento: a triagem automática publica na hora quando está tudo certo ou diz o que ajustar. Depois, acompanhe inscrições, check-ins e resultados em um só lugar." },
] as const;

/** Highlight benefits as implemented: list ordering (lib/promotions.ts), badge and larger map pin. */
const highlightBenefits: Feature[] = [
  { icon: ArrowUpToLine, title: "No topo da agenda e da página inicial", text: `O evento sobe para o topo da agenda e de "Mais eventos para descobrir". Até ${MAX_FEATURED_ON_TOP} destaques ficam no topo ao mesmo tempo, por data.` },
  { icon: Sparkles, title: "Selo \"Destaque\"", text: "O cartão do evento mostra o selo, identificado para o público como destaque patrocinado." },
  { icon: MapPin, title: "Pin maior no mapa", text: "O evento ganha um pin maior no mapa, mais fácil de notar entre os eventos da região." },
];

const highlightSteps = [
  { title: "Publique o evento", text: "O destaque vale para eventos publicados e ainda não encerrados." },
  { title: "Clique em \"Destacar evento\"", text: "Em Meus eventos, escolha o evento, o pacote e gere o pedido." },
  { title: "Pague o Pix e avise", text: "Use \"Já paguei\" no pedido. Ativamos o destaque depois de conferir o pagamento." },
] as const;

const faq = [
  { q: "Quanto custa?", a: "Hoje o uso por organizadores é gratuito, em um piloto com os primeiros organizadores. Os itens pagos são o destaque opcional de eventos, com preços informados nesta página antes de qualquer pedido, e, se você vender ingressos pelo EventMap, a taxa de 10% por ingresso vendido. Planos pagos ainda estão em definição e, se forem criados, terão preço e condições informados antes de qualquer cobrança." },
  { q: "O EventMap vende ingressos?", a: "Sim, de forma opcional, por Pix: você conecta sua conta do Mercado Pago, o dinheiro cai direto nela e o EventMap retém uma taxa de 10% por ingresso vendido (o Mercado Pago também desconta a tarifa do Pix). A venda de ingressos pagos é liberada depois que o seu primeiro evento for aprovado. Se preferir, informe o link da sua bilheteria; a inscrição gratuita no EventMap continua funcionando como confirmação de presença com controle de lotação e check-in." },
  { q: "Preciso esperar aprovação para virar organizador?", a: "Não. Com o e-mail da conta confirmado, você ativa o acesso de organizador na hora e já pode criar eventos. Cada evento enviado passa por uma triagem automática: se estiver tudo certo, ele é publicado na hora; se faltar algo, você recebe o que ajustar. O primeiro evento de cada organizador e os casos suspeitos são conferidos pela equipe, e o resultado chega pela central de notificações." },
  { q: "Meu evento já está no EventMap. Como assumo a administração?", a: "Alguns eventos são cadastrados pela equipe a partir de fontes oficiais. Na página do evento, use \"Sou o organizador deste evento\". Depois de confirmar sua identidade, a equipe transfere o evento para sua conta." },
  { q: "Quem pode ver os dados dos participantes?", a: "Nome e e-mail de quem se inscreve ficam visíveis para você, para a equipe que você adicionar ao evento e para a administração do EventMap, apenas para gestão daquele evento, conforme os Termos de Uso e a LGPD." },
  { q: "Posso ter pessoas da equipe ajudando no check-in?", a: "Sim. Pessoas adicionadas à equipe do evento podem fazer o check-in dos participantes sem acesso às demais configurações." },
] as const;

const freePlan = ["Publicação de eventos com triagem automática", "Inscrições, lotação e lista de espera", "Check-in por QR com equipe", "Comunidade, chat e notificações", "Resultados e funil por evento"];
const ticketPlan = ["Pix com confirmação automática", "O dinheiro cai direto na sua conta do Mercado Pago", "Quem compra paga o preço que você anunciou", "Cupons de desconto e QR de entrada por ingresso"];

const linkClass = "rounded-sm font-medium text-brand underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const card = "rounded-[22px] border border-border bg-card shadow-[var(--em-shadow-card)]";
const stepBadge = "inline-flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-sm font-bold text-background";

/** Where "Publicar meu evento grátis" leads: sign up, activate organizer access, or straight to the event form. */
function primaryAction(signedIn: boolean, role: string | null | undefined): { primary: SalesCta; secondary?: SalesCta } {
  const label = "Publicar meu evento grátis";
  if (!signedIn) return {
    primary: { href: authPathWithReturn("/register", "/para-organizadores#pedir-acesso"), label },
    secondary: { href: authPathWithReturn("/login", "/para-organizadores#pedir-acesso"), label: "Já tenho conta" },
  };
  if (role === "PROMOTER" || role === "ADMIN") return { primary: { href: "/CriarEvento", label }, secondary: { href: "/myEvents", label: "Ir para Meus eventos" } };
  return { primary: { href: "#pedir-acesso", label } };
}

export default async function ForOrganizersPage() {
  const [session, stats, voices] = await Promise.all([
    getServerSession(authOptions).catch(() => null),
    getPublicStats(),
    listApprovedTestimonials(6),
  ]);
  const signedIn = Boolean(session?.user?.id);
  const { primary, secondary } = primaryAction(signedIn, session?.user?.role);
  const statItems = visiblePublicStats(stats);

  return <div className="w-full min-w-0 overflow-x-clip">
    <div className="mx-auto max-w-6xl space-y-20 px-4 pb-28 pt-6 sm:space-y-28 sm:px-6 sm:pt-10 md:pb-16 lg:px-10">
      <div className="space-y-5">
        <SalesHero
          primary={primary}
          secondary={secondary}
          note={<>Grátis no piloto para publicar, receber inscrições e fazer check-in. Venda de ingressos por Pix é opcional, com taxa de 10% por ingresso vendido.</>}
        />
        <PublicStatsStrip items={statItems} />
      </div>

      <SalesStory />

      <RevenueCalculator />

      <section aria-labelledby="org-features" className="space-y-8">
        <div className="max-w-2xl">
          <p className="em-eyebrow">Recursos</p>
          <h2 id="org-features" className="em-title mt-3">Tudo o que você usa hoje, do anúncio à <Highlight>portaria</Highlight></h2>
          <p className="em-subtitle mt-4">Recursos disponíveis agora para contas de organizador.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, text }) => <li key={title} className={`${card} em-surface-interactive p-5`}>
            <span className="inline-flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-brand/10 text-brand"><Icon className="h-6 w-6" aria-hidden="true" /></span>
            <h3 className="mt-4 font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
          </li>)}
        </ul>
      </section>

      <section id="planos" aria-labelledby="org-plans" className="scroll-mt-24 space-y-8">
        <div className="max-w-2xl">
          <p className="em-eyebrow">Preços</p>
          <h2 id="org-plans" className="em-title mt-3">Preço <Highlight>simples</Highlight> e sem surpresa</h2>
          <p className="em-subtitle mt-4">Publicar é grátis. Você só paga se vender ingressos pelo EventMap ou se escolher contratar um destaque. Ainda não há cobrança por planos.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <article aria-labelledby="plan-pilot" className="relative flex flex-col rounded-[22px] border-2 border-primary/50 bg-card p-6 shadow-[var(--em-shadow-elevated)]">
            <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">Disponível agora</span>
            <p className="text-sm font-semibold text-brand">Grátis</p>
            <h3 id="plan-pilot" className="mt-2 text-xl font-semibold">Piloto gratuito para os primeiros organizadores</h3>
            <p className="mt-3 text-4xl font-bold tracking-tight">Grátis</p>
            <p className="mt-1 text-sm text-muted-foreground">Sem taxa por inscrição e sem mensalidade.</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm leading-6 text-muted-foreground">
              {freePlan.map(item => <li key={item} className="flex gap-2"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />{item}</li>)}
            </ul>
            <SalesCtaLink href={primary.href} className={`${salesPrimaryCta} mt-6`}>{primary.label}</SalesCtaLink>
          </article>
          <article aria-labelledby="plan-tickets" className={`${card} flex flex-col p-6`}>
            <p className="text-sm font-semibold text-brand">Ingressos</p>
            <h3 id="plan-tickets" className="mt-2 text-xl font-semibold">Venda por Pix, opcional</h3>
            <p className="mt-3 text-4xl font-bold tracking-tight">{TICKET_FEE_PERCENT}%</p>
            <p className="mt-1 text-sm text-muted-foreground">por ingresso vendido, descontado do valor do ingresso.</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm leading-6 text-muted-foreground">
              {ticketPlan.map(item => <li key={item} className="flex gap-2"><Ticket className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />{item}</li>)}
            </ul>
            <p className="mt-5 text-xs leading-5 text-muted-foreground">Mais a tarifa do Pix cobrada pelo Mercado Pago. Liberado depois que o seu primeiro evento for aprovado. <a href="#calculadora" className={linkClass}>Simular valores</a></p>
          </article>
          <article aria-labelledby="plan-highlight" className={`${card} flex flex-col p-6`}>
            <p className="text-sm font-semibold text-brand">Destaque</p>
            <h3 id="plan-highlight" className="mt-2 text-xl font-semibold">Seja visto primeiro, quando quiser</h3>
            <ul className="mt-3 space-y-2">
              {PROMOTION_PACKAGES.map(item => <li key={item.id} className="flex items-baseline justify-between gap-3 rounded-2xl bg-muted/50 px-4 py-3">
                <span className="font-semibold">{item.label}</span>
                <span className="text-2xl font-bold tracking-tight">{formatPromotionAmount(item.amountCents)}</span>
              </li>)}
            </ul>
            <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">Topo da agenda e da página inicial, selo de destaque patrocinado e pin maior no mapa. Pagamento único via Pix.</p>
            <a href="#destaque" className={`${linkClass} mt-5 self-start`}>Como o destaque funciona</a>
          </article>
        </div>
        <details className={`group ${card}`}>
          <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span><span className="font-semibold">Pro e Enterprise</span> <span className="text-sm text-muted-foreground">· em definição para quem faz eventos com frequência, produtoras e instituições</span></span>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand">Entrar na lista de interesse<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" /></span>
          </summary>
          <div className="border-t border-border p-5">
            <p className="mb-4 text-sm leading-6 text-muted-foreground">Entre na lista para ajudar a definir o que entra em cada plano e ser avisado quando estiverem disponíveis.</p>
            <OrganizerRequestPanel interest="plans" returnTo="/para-organizadores#planos" />
          </div>
        </details>
      </section>

      <section id="destaque" aria-labelledby="org-highlight" className="scroll-mt-24 space-y-8 rounded-[28px] border border-border bg-card p-5 shadow-[var(--em-shadow-card)] sm:p-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <div>
            <FeaturedBadge />
            <h2 id="org-highlight" className="em-title em-title-sm mt-4">Destaque seu <Highlight>evento</Highlight></h2>
            <p className="em-subtitle mt-3">Um impulso opcional e pago para o evento ser visto primeiro por quem procura o que fazer.</p>
            <ul className="mt-6 space-y-5">
              {highlightBenefits.map(({ icon: Icon, title, text }) => <li key={title} className="flex gap-4">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p></div>
              </li>)}
            </ul>
          </div>
          <div>
            <figure className="mb-6 rounded-[22px] border border-border bg-background p-4">
              <FeaturedComparison event={{ nome: "Seu evento aqui", category: "Música", endereco: "Sua cidade" }} />
              <figcaption className="mt-3 text-xs leading-5 text-muted-foreground">Exemplo ilustrativo: o mesmo card sem e com destaque. O selo “Destaque” sempre indica que é patrocinado.</figcaption>
            </figure>
            <h3 className="sr-only">Pacotes de destaque</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {PROMOTION_PACKAGES.map(item => <li key={item.id} className="rounded-[22px] border border-border bg-background p-5">
                <p className="font-semibold">{item.label} de destaque</p>
                <p className="mt-1 text-3xl font-bold tracking-tight">{formatPromotionAmount(item.amountCents)}</p>
                <p className="mt-1 text-sm text-muted-foreground">Pagamento único via Pix</p>
              </li>)}
            </ul>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">Pagamento via Pix, confirmado pela equipe. O destaque começa quando o pagamento é confirmado.</p>
          </div>
        </div>
        <div>
          <h3 className="text-lg font-semibold">Como destacar</h3>
          <ol className="mt-4 grid gap-4 md:grid-cols-3">
            {highlightSteps.map((step, index) => <li key={step.title} className="rounded-2xl bg-muted/40 p-5">
              <span aria-hidden="true" className={stepBadge}>{index + 1}</span>
              <h4 className="mt-4 font-semibold"><span className="sr-only">Passo {index + 1}: </span>{step.title}</h4>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.text}</p>
            </li>)}
          </ol>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {signedIn
            ? <Link href="/myEvents" className="em-btn em-btn-primary min-h-12"><Sparkles className="h-4 w-4" aria-hidden="true" /> Ir para Meus eventos</Link>
            : <SalesCtaLink href={primary.href} className="em-btn em-btn-primary min-h-12">{primary.label}</SalesCtaLink>}
          <p className="text-sm leading-6 text-muted-foreground sm:ml-2">Disponível para contas de organizador com evento publicado.</p>
        </div>
      </section>

      <OrganizerVoices items={voices} />

      <section id="pedir-acesso" data-sales-hide-sticky aria-labelledby="org-request" className={`scroll-mt-24 grid gap-8 ${card} rounded-[28px] p-5 sm:p-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`}>
        <div>
          <p className="em-eyebrow">Comece agora</p>
          <h2 id="org-request" className="em-title em-title-sm mt-3">Ativar acesso de organizador</h2>
          <p className="mt-3 leading-7 text-muted-foreground">Leva menos de 1 minuto: informe sua produtora ou marca e a cidade, aceite as regras e comece a criar seu primeiro evento. Cada evento passa por uma triagem automática antes de aparecer no mapa.</p>
          <ol className="mt-6 space-y-4">
            {steps.map((step, index) => <li key={step.title} className="flex gap-3">
              <span aria-hidden="true" className={`${stepBadge} shrink-0`}>{index + 1}</span>
              <div><h3 className="font-semibold"><span className="sr-only">Passo {index + 1}: </span>{step.title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{step.text}</p></div>
            </li>)}
          </ol>
          <p className="mt-6 text-sm leading-6 text-muted-foreground">As regras para organizadores fazem parte dos <Link href="/termos" className={linkClass}>Termos de Uso</Link>.</p>
        </div>
        <div className="rounded-[22px] border border-border bg-background p-5 sm:p-6">
          <OrganizerRequestPanel interest="access" returnTo="/para-organizadores#pedir-acesso" />
        </div>
      </section>

      <section aria-labelledby="org-faq" className="mx-auto max-w-3xl space-y-6">
        <h2 id="org-faq" className="em-title em-title-sm">Perguntas frequentes</h2>
        <div className={`divide-y divide-border ${card}`}>
          {faq.map(item => <details key={item.q} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {item.q}
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
            </summary>
            <p className="px-5 pb-5 text-sm leading-6 text-muted-foreground">{item.a}</p>
          </details>)}
        </div>
      </section>

      <section aria-labelledby="org-final" data-sales-hide-sticky className="em-banner-dark px-6 py-12 text-center sm:px-12 sm:py-16">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-24 h-72 w-72 rounded-full border-[56px] border-cta opacity-30" />
        <h2 id="org-final" className="relative mx-auto max-w-2xl text-balance text-[clamp(30px,4vw,48px)] font-bold leading-[1.05] tracking-[-0.035em]">Coloque seu próximo evento no <Highlight>mapa</Highlight></h2>
        <p className="relative mx-auto mt-4 max-w-xl text-base leading-7 opacity-75">Publicar é grátis. Você decide se quer vender ingressos ou destacar o evento.</p>
        <div className="relative mt-8 flex justify-center">
          <SalesCtaLink href={primary.href} className={salesPrimaryCta}>{primary.label}<ArrowRight className="size-4" aria-hidden="true" /></SalesCtaLink>
        </div>
      </section>
    </div>
    <StickyCtaBar href={primary.href} label="Publicar grátis" />
  </div>;
}
