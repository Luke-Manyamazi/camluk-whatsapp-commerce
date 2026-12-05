import { supabase } from "../lib/supabase.js";
import { getWhatsAppChannelById, getWhatsAppChannelForBusiness } from "./whatsapp-channels.js";
import { sendWhatsAppText } from "./whatsapp.js";
function mapMessage(data: any) {
  return {
    id: data.id,
    conversationId: data.conversation_id,
    direction: data.direction,
    content: data.content,
    createdAt: data.created_at,
    externalMessageId: data.external_message_id,
    deliveryStatus: data.delivery_status,
    deliveryError: data.delivery_error,
    deliveredAt: data.delivered_at,
    readAt: data.read_at,
    failedAt: data.failed_at,
  };
}
export async function getMessages(conversationId: string, businessId: string) {
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (conversationError)
    throw new Error(`Failed to validate conversation: ${conversationError.message}`);
  if (!conversation) return [];
  const { data, error } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, direction, content, created_at, external_message_id, delivery_status, delivery_error, delivered_at, read_at, failed_at",
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load messages: ${error.message}`);
  return (data ?? []).map(mapMessage);
}
async function sendOutbound(
  conversationId: string,
  businessId: string,
  content: string,
  existingMessageId?: string,
) {
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("id,customer_id,status,whatsapp_channel_id")
    .eq("id", conversationId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (conversationError)
    throw new Error(`Failed to validate conversation: ${conversationError.message}`);
  if (!conversation) return null;
  const text = content.trim();
  if (!text) throw new Error("Message content is required.");
  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("phone")
    .eq("id", conversation.customer_id)
    .eq("business_id", businessId)
    .maybeSingle();
  if (customerError)
    throw new Error(`Failed to load conversation customer: ${customerError.message}`);
  if (!customer?.phone)
    throw new Error("Conversation customer does not have a WhatsApp phone number.");
  const channel = conversation.whatsapp_channel_id
    ? await getWhatsAppChannelById(conversation.whatsapp_channel_id, businessId)
    : await getWhatsAppChannelForBusiness(businessId);
  if (!channel) throw new Error("No active WhatsApp channel is configured for this conversation.");
  let pending: any;
  if (existingMessageId) {
    const { data, error } = await supabase
      .from("messages")
      .update({
        delivery_status: "pending",
        delivery_error: null,
        failed_at: null,
        whatsapp_channel_id: channel.id,
      })
      .eq("id", existingMessageId)
      .eq("conversation_id", conversationId)
      .eq("delivery_status", "failed")
      .select(
        "id, conversation_id, direction, content, created_at, external_message_id, delivery_status",
      )
      .maybeSingle();
    if (error) throw new Error(`Failed to prepare message retry: ${error.message}`);
    if (!data) return null;
    pending = data;
  } else {
    const { data, error } = await supabase
      .from("messages")
      .insert({
        conversation_id: conversationId,
        direction: "outbound",
        content: text,
        delivery_status: "pending",
        whatsapp_channel_id: channel.id,
      })
      .select(
        "id, conversation_id, direction, content, created_at, external_message_id, delivery_status",
      )
      .single();
    if (error) throw new Error(`Failed to create pending outbound message: ${error.message}`);
    pending = data;
  }
  try {
    const delivery = await sendWhatsAppText(customer.phone, text, channel);
    if (!delivery.sent) throw new Error(delivery.message ?? "WhatsApp sending failed.");
    const { data, error } = await supabase
      .from("messages")
      .update({
        external_message_id: delivery.messageId ?? null,
        delivery_status: "sent",
        delivery_error: null,
        failed_at: null,
      })
      .eq("id", pending.id)
      .eq("conversation_id", conversationId)
      .select(
        "id, conversation_id, direction, content, created_at, external_message_id, delivery_status, delivery_error, delivered_at, read_at, failed_at",
      )
      .single();
    if (error) throw new Error(`Failed to update outbound delivery status: ${error.message}`);
    return {
      ...mapMessage(data),
      delivery: { mode: delivery.mode, sent: delivery.sent, messageId: delivery.messageId },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "WhatsApp delivery failed.";
    await supabase
      .from("messages")
      .update({
        delivery_status: "failed",
        delivery_error: message.slice(0, 1000),
        failed_at: new Date().toISOString(),
      })
      .eq("id", pending.id)
      .eq("conversation_id", conversationId);
    throw new Error(message);
  }
}
export async function createMessage(conversationId: string, businessId: string, content: string) {
  return sendOutbound(conversationId, businessId, content);
}
export async function retryFailedMessage(
  conversationId: string,
  messageId: string,
  businessId: string,
) {
  const { data: message, error } = await supabase
    .from("messages")
    .select("id,content,direction,delivery_status,conversations!inner(business_id)")
    .eq("id", messageId)
    .eq("conversation_id", conversationId)
    .eq("conversations.business_id", businessId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load message for retry: ${error.message}`);
  if (!message || message.direction !== "outbound" || message.delivery_status !== "failed")
    return null;
  return sendOutbound(conversationId, businessId, message.content, message.id);
}
