import type { Metadata } from "next";
import AdminGrantPromotion from "@/components/MyComponents/promotions/AdminGrantPromotion";

export const metadata: Metadata = { title: "Destacar evento" };

export default function AdminGrantPromotionPage() {
  return <AdminGrantPromotion />;
}
