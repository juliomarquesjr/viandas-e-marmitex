"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Users, Clock, CheckCircle, Receipt, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RangeOption, SalesPoint, StatusTotals, CustomerDebtor } from "./types";
import { SalesOverPeriodCard } from "./components/SalesOverPeriodCard";
import { StatusComparisonCard } from "./components/StatusComparisonCard";
import { SalesDistributionCard } from "./components/SalesDistributionCard";
import { TopDebtorsCard } from "./components/TopDebtorsCard";
import { RangeSelector } from "./components/RangeSelector";
import { CardContent, CardHighlighted } from "../components/ui/card";
import { SimplePageHeader } from "./components/layout/PageHeader";
import { AttentionPanel } from "./components/attention/AttentionPanel";
import "./dashboard.css";

const RANGE_OPTIONS: RangeOption[] = [
    { label: "7 dias", value: 7 },
    { label: "15 dias", value: 15 },
    { label: "20 dias", value: 20 },
    { label: "30 dias", value: 30 }
];

type DashboardAggregate = {
    days: number;
    daily: { date: string; totalCents: number; pendingCents: number; confirmedCents: number; orders: number }[];
    totals: { totalCents: number; pendingCents: number; confirmedCents: number; orders: number; ticketMedioCents: number };
    previous: { totalCents: number; orders: number };
    byProduct: { name: string; totalCents: number }[];
    byPayment: { method: string; totalCents: number }[];
};

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
});

// ------- KPI Card -------

const iconBg: Record<string, string> = {
    success: "bg-emerald-50",
    info: "bg-blue-50",
    warning: "bg-amber-50",
    primary: "bg-slate-100",
    error: "bg-red-50",
};
const iconColor: Record<string, string> = {
    success: "text-emerald-600",
    info: "text-blue-600",
    warning: "text-amber-600",
    primary: "text-slate-600",
    error: "text-red-600",
};

type KpiCardProps = {
    color: "success" | "info" | "warning" | "primary" | "error";
    icon: React.ElementType;
    label: string;
    value: string;
    subtitle: string;
    trend?: number | null;
};

function KpiCard({ color, icon: Icon, label, value, subtitle, trend }: KpiCardProps) {
    return (
        <CardHighlighted highlightColor={color}>
            <CardContent className="p-5">
                <div className="flex items-start justify-between">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-500 mb-1">{label}</p>
                        <p className="text-xl xl:text-2xl font-bold text-slate-900 whitespace-nowrap">{value}</p>
                        {trend != null && (
                            <div className="flex items-center gap-1 mt-1.5">
                                {trend >= 0 ? (
                                    <TrendingUp className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                ) : (
                                    <TrendingDown className="h-3.5 w-3.5 text-red-500 shrink-0" />
                                )}
                                <span className={cn("text-xs font-medium", trend >= 0 ? "text-emerald-600" : "text-red-600")}>
                                    {trend >= 0 ? "+" : ""}{trend.toFixed(1)}%
                                </span>
                                <span className="text-xs text-slate-400">vs anterior</span>
                            </div>
                        )}
                        <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
                    </div>
                    <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ml-3", iconBg[color])}>
                        <Icon className={cn("h-5 w-5", iconColor[color])} />
                    </div>
                </div>
            </CardContent>
        </CardHighlighted>
    );
}

// ------- Page -------

export default function AdminHome() {
    const [globalRange, setGlobalRange] = useState<number>(7);
    const [aggregate, setAggregate] = useState<DashboardAggregate | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [debtors, setDebtors] = useState<CustomerDebtor[]>([]);
    const [debtorsSummary, setDebtorsSummary] = useState<{ totalDebtors: number; totalBalanceCents: number } | null>(null);
    const [debtorsLoading, setDebtorsLoading] = useState<boolean>(false);
    const [debtorsError, setDebtorsError] = useState<string | null>(null);

    // Agregação no servidor: trocar o período faz uma nova consulta pequena
    // ao backend (antes baixava até 5.000 pedidos e somava no navegador).
    useEffect(() => {
        let cancelled = false;
        const fetchAggregate = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await fetch(`/api/reports/dashboard?days=${globalRange}`, { cache: "no-store" });
                if (!response.ok) throw new Error("Falha ao carregar vendas.");
                const payload = await response.json();
                if (!cancelled) setAggregate(payload?.data ?? null);
            } catch (fetchError) {
                if (!cancelled) {
                    setError(fetchError instanceof Error ? fetchError.message : "Não foi possível carregar as vendas.");
                    setAggregate(null);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchAggregate();
        return () => { cancelled = true; };
    }, [globalRange]);

    useEffect(() => {
        const fetchDebtors = async () => {
            setDebtorsLoading(true);
            setDebtorsError(null);
            try {
                // Só a primeira página (top 20) + resumo agregado do servidor.
                const response = await fetch("/api/reports/debtors?page=1&size=20", { cache: "no-store" });
                if (!response.ok) throw new Error("Falha ao carregar saldos de ficha.");
                const payload = await response.json();
                setDebtors(Array.isArray(payload?.data) ? (payload.data as CustomerDebtor[]) : []);
                setDebtorsSummary(payload?.summary ?? null);
            } catch (fetchError) {
                setDebtors([]);
                setDebtorsSummary(null);
                setDebtorsError(
                    fetchError instanceof Error ? fetchError.message : "Não foi possível carregar os saldos de ficha."
                );
            } finally {
                setDebtorsLoading(false);
            }
        };
        fetchDebtors();
    }, []);

    const formatCurrency = useCallback((value: number) => currencyFormatter.format(value), []);

    const salesChartData = useMemo<SalesPoint[]>(() => {
        if (!aggregate) return [];
        return aggregate.daily.map((day) => {
            const [, month, dayOfMonth] = day.date.split("-");
            return {
                day: `${dayOfMonth}/${month}`,
                total: day.totalCents / 100,
                pending: day.pendingCents / 100,
                confirmed: day.confirmedCents / 100,
            };
        });
    }, [aggregate]);

    const totalSales = (aggregate?.totals.totalCents ?? 0) / 100;
    const totalsByStatus = useMemo<StatusTotals>(() => ({
        pending: (aggregate?.totals.pendingCents ?? 0) / 100,
        confirmed: (aggregate?.totals.confirmedCents ?? 0) / 100,
    }), [aggregate]);
    const ticketMedio = (aggregate?.totals.ticketMedioCents ?? 0) / 100;

    const salesTrend = useMemo<number | null>(() => {
        const previous = aggregate?.previous.totalCents ?? 0;
        if (!aggregate || previous === 0) return null;
        return (((aggregate.totals.totalCents - previous) / previous) * 100);
    }, [aggregate]);

    const productSalesData = useMemo(
        () => (aggregate?.byProduct ?? []).map((entry) => ({ name: entry.name, value: entry.totalCents / 100 })),
        [aggregate]
    );

    const paymentMethodLabels: Record<string, string> = {
        cash: "Dinheiro",
        credit: "Crédito",
        debit: "Débito",
        pix: "Pix",
        invoice: "Ficha cliente",
    };

    const paymentMethodData = useMemo(
        () => (aggregate?.byPayment ?? [])
            .map((entry) => ({
                method: entry.method,
                name: paymentMethodLabels[entry.method] || "Outros",
                value: entry.totalCents / 100,
            }))
            .filter((entry) => entry.value > 0),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [aggregate]
    );

    const totalProductSales = useMemo(() => productSalesData.reduce((sum, item) => sum + item.value, 0), [productSalesData]);
    const totalPaymentSales = useMemo(() => paymentMethodData.reduce((sum, item) => sum + item.value, 0), [paymentMethodData]);
    const totalDebtorBalance = (debtorsSummary?.totalBalanceCents ?? debtors.reduce((sum, d) => sum + d.balanceCents, 0)) / 100;
    const debtorCount = debtorsSummary?.totalDebtors ?? debtors.length;

    return (
        <>
            <SimplePageHeader
                title="Dashboard"
                description="Visão geral de vendas e operações"
                icon={LayoutDashboard}
                actions={
                    <RangeSelector
                        options={RANGE_OPTIONS}
                        currentValue={globalRange}
                        onSelect={setGlobalRange}
                    />
                }
            />

            {/* O que está esperando o dono: pedidos novos e pagamentos para conferir */}
            <AttentionPanel />

            <div className="space-y-6 mt-6">
                {/* KPI Cards */}
                <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
                    <KpiCard
                        color="success"
                        icon={TrendingUp}
                        label="Total de Vendas"
                        value={formatCurrency(totalSales)}
                        subtitle={`Últimos ${globalRange} dias`}
                        trend={salesTrend}
                    />
                    <KpiCard
                        color="info"
                        icon={CheckCircle}
                        label="Confirmadas"
                        value={formatCurrency(totalsByStatus.confirmed)}
                        subtitle={`Últimos ${globalRange} dias`}
                    />
                    <KpiCard
                        color="warning"
                        icon={Clock}
                        label="Vendas em aberto"
                        value={formatCurrency(totalsByStatus.pending)}
                        subtitle="Vendas ainda não confirmadas"
                    />
                    <KpiCard
                        color="primary"
                        icon={Receipt}
                        label="Ticket Médio"
                        value={formatCurrency(ticketMedio)}
                        subtitle={`Últimos ${globalRange} dias`}
                    />
                    <KpiCard
                        color="error"
                        icon={Users}
                        label="Clientes Devedores"
                        value={String(debtorCount)}
                        subtitle={`${formatCurrency(totalDebtorBalance)} em aberto`}
                    />
                </div>

                {/* Gráfico de Vendas — full width */}
                <SalesOverPeriodCard
                    loading={loading}
                    error={error}
                    chartData={salesChartData}
                    formatCurrency={formatCurrency}
                />

                {/* Status + Devedores — lado a lado */}
                <div className="grid gap-4 lg:grid-cols-2">
                    <StatusComparisonCard
                        loading={loading}
                        error={error}
                        chartData={salesChartData}
                        totalsByStatus={totalsByStatus}
                        formatCurrency={formatCurrency}
                    />
                    <TopDebtorsCard
                        loading={debtorsLoading}
                        error={debtorsError}
                        debtors={debtors}
                        totalDebtors={debtorsSummary?.totalDebtors}
                        totalBalanceCents={debtorsSummary?.totalBalanceCents}
                        formatCurrency={formatCurrency}
                    />
                </div>

                {/* Distribuição — full width */}
                <SalesDistributionCard
                    loading={loading}
                    productSalesData={productSalesData}
                    paymentMethodData={paymentMethodData}
                    totalProductSales={totalProductSales}
                    totalPaymentSales={totalPaymentSales}
                    formatCurrency={formatCurrency}
                />
            </div>
        </>
    );
}
