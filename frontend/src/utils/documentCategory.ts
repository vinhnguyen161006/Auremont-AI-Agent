import type { DocumentCategory } from "../types";

/** Every document category with its Vietnamese label, "other" last. */
export const DOCUMENT_CATEGORIES: Array<[DocumentCategory, string]> = [
  ["sales_policy", "Chính sách bán hàng"],
  ["price_list", "Bảng giá"],
  ["inventory_snapshot", "Giỏ hàng / tồn kho"],
  ["subdivision_info", "Thông tin phân khu"],
  ["building_info", "Thông tin tòa"],
  ["floor_plan", "Mặt bằng"],
  ["payment_schedule", "Tiến độ thanh toán"],
  ["promotion", "Ưu đãi / khuyến mại"],
  ["legal_document", "Tài liệu pháp lý"],
  ["contract_template", "Hợp đồng / biểu mẫu"],
  ["internal_guide", "Tài liệu nội bộ"],
  ["other", "Khác"],
];

export function documentCategoryLabel(category: string): string {
  return DOCUMENT_CATEGORIES.find(([key]) => key === category)?.[1] ?? "Khác";
}
