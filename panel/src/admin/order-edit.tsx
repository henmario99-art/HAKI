import { useLocalSearchParams } from "expo-router";
import { EditOrderForm } from "./order-form";
import { useAdmin } from "./store";
import { Empty, Screen } from "./ui";

/** Edits a saved order: customer, delivery, garments and shipping. The phone
 * has the form of a new order (order-form.tsx), with its payment and photo. */
export function EditOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useAdmin();
  const order = state.orders.find((o) => o.id === id);
  if (!order || order.archived)
    return (
      <Screen title="Editar pedido" back>
        <Empty title={order ? "Restaura el pedido para editarlo" : "Pedido no encontrado"} />
      </Screen>
    );
  // Keyed by id: opening another order starts from its own data.
  // Mario (17/12): the computer edits with the phone's form too.
  return <EditOrderForm key={order.id} order={order} />;
}
