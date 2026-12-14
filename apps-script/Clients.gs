function normalizeClient_(row) {
  return {
    document: String(row.Cedula_NIT || ''),
    documentType: String(row.Tipo_Documento || ''),
    name: String(row.Nombre_Completo || ''),
    phone: String(row.Telefono || ''),
    alternatePhone: String(row.Telefono_Alterno || ''),
    email: String(row.Email || ''),
    address: String(row.Direccion || ''),
    city: String(row.Ciudad || ''),
    branch: normalizeCode_(row.Sede_Origen),
    notes: String(row.Notas || ''),
    folderUrl: String(row.URL_Carpeta_Cliente || ''),
    registeredAt: valueDateIso_(row.Fecha_Registro),
    lastPurchaseAt: valueDateIso_(row.Ultima_Compra),
    status: normalizeCode_(row.Estado || 'ACTIVO')
  };
}

function normalizeClientQuote_(row) {
  return {
    number: String(row.Numero_Cotizacion || ''),
    date: valueDateIso_(row.Fecha),
    branch: normalizeCode_(row.Sede),
    description: String(row.Descripcion_Items || ''),
    notes: String(row.Observaciones || ''),
    subtotal: valueNumber_(row.Subtotal),
    discount: valueNumber_(row.Descuento),
    total: valueNumber_(row.Total_Cotizado),
    validityDays: valueNumber_(row.Vigencia_Dias),
    deliveryTime: String(row.Tiempo_Entrega || ''),
    paymentTerms: String(row.Condiciones_Pago || ''),
    status: normalizeCode_(row.Estado || 'BORRADOR'),
    convertedOrder: String(row.Convertida_OP || ''),
    pdfUrl: String(row.URL_PDF_Cotizacion || '')
  };
}

function normalizeClientPayment_(row) {
  return {
    number: String(row.Numero_Recibo || ''),
    orderNumber: String(row.Numero_OP || ''),
    date: valueDateIso_(row.Fecha_Pago),
    value: valueNumber_(row.Valor_Abono),
    method: normalizeCode_(row.Medio_Pago),
    reference: String(row.Referencia || ''),
    comment: String(row.Comentario || ''),
    previousBalance: valueNumber_(row.Saldo_Anterior),
    newBalance: valueNumber_(row.Saldo_Nuevo),
    pdfUrl: String(row.URL_PDF_Recibo || ''),
    supportUrl: String(row.URL_Soporte_Pago || ''),
    status: normalizeCode_(row.Estado_Registro || 'ACTIVO')
  };
}

function clientRelatedOrders_(document) {
  return listRows_('Ordenes_Pedido').filter(function(row) {
    return String(row.Cedula_NIT || '').trim() === document;
  }).map(normalizeOrder_).sort(function(a, b) {
    return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
  });
}

function clientRelatedQuotes_(document) {
  return listRows_('Cotizaciones').filter(function(row) {
    return String(row.Cedula_NIT || '').trim() === document;
  }).map(normalizeClientQuote_).sort(function(a, b) {
    return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
  });
}

function clientRelatedPayments_(document) {
  return listRows_('Abonos').filter(function(row) {
    return String(row.Cedula_NIT || '').trim() === document && normalizeCode_(row.Estado_Registro || 'ACTIVO') !== 'ANULADO';
  }).map(normalizeClientPayment_).sort(function(a, b) {
    return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
  });
}

function clientSummary_(client, orders) {
  var activeOrders = orders.filter(function(order) { return order.status !== 'ANULADA'; });
  return {
    document: client.document,
    documentType: client.documentType,
    name: client.name,
    phone: client.phone,
    email: client.email,
    city: client.city,
    branch: client.branch,
    status: client.status,
    orderCount: orders.length,
    activeOrderCount: activeOrders.length,
    balance: activeOrders.reduce(function(total, order) { return total + valueNumber_(order.balance); }, 0),
    lastPurchaseAt: client.lastPurchaseAt
  };
}

function clientSearchText_(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

// Compare formatted numbers without parsing them as numbers or changing the stored ID.
function clientSearchNumber_(value) {
  return String(value || '').replace(/[\s().+-]/g, '');
}

function clientSearchRank_(row, query, number) {
  if (!query) return 0;
  var document = String(row.Cedula_NIT || '').trim().toLowerCase();
  if (document === query) return 0;
  var id = number && clientSearchNumber_(document);
  if (id && id === number) return 1;
  var phone = number && clientSearchNumber_(row.Telefono);
  var alternate = number && clientSearchNumber_(row.Telefono_Alterno);
  if (number && (phone === number || alternate === number)) return 2;
  var name = clientSearchText_(row.Nombre_Completo);
  if (name === query) return 2;
  if (document.indexOf(query) === 0 || (number && id.indexOf(number) === 0)) return 3;
  if (name.indexOf(query) === 0) return 4;
  if (document.indexOf(query) >= 0 || name.indexOf(query) >= 0) return 5;
  if (number && (id.indexOf(number) >= 0 || phone.indexOf(number) >= 0 || alternate.indexOf(number) >= 0)) return 5;
  var other = [row.Tipo_Documento, row.Telefono, row.Telefono_Alterno, row.Email, row.Direccion, row.Ciudad];
  return clientSearchText_(other.join(' ')).indexOf(query) >= 0 ? 6 : -1;
}

function listClients_(payload, session) {
  requirePermission_(session, 'clientes.read');
  var query = clientSearchText_(payload && payload.query);
  var number = /^[\d\s().+-]+$/.test(query) ? clientSearchNumber_(query) : '';
  var branch = normalizeCode_(payload && payload.branch);
  var status = normalizeCode_(payload && payload.status);
  var limit = Math.min(MADERARTE_APP.MAX_PAGE_SIZE, Math.max(1, Number(payload && payload.limit || 30)));
  var matches = [];
  listRows_('Clientes').forEach(function(row) {
    if (branch && normalizeCode_(row.Sede_Origen) !== branch) return;
    if (status && normalizeCode_(row.Estado || 'ACTIVO') !== status) return;
    var rank = clientSearchRank_(row, query, number);
    if (rank >= 0) matches.push({ row: row, rank: rank });
  });
  matches.sort(function(a, b) {
    return a.rank - b.rank ||
      String(a.row.Nombre_Completo || '').localeCompare(String(b.row.Nombre_Completo || ''), 'es') ||
      String(a.row.Cedula_NIT || '').localeCompare(String(b.row.Cedula_NIT || ''));
  });
  var page = matches.slice(0, limit).map(function(match) { return normalizeClient_(match.row); });
  var lookupOnly = payload && payload.lookupOnly === true;
  var ordersByDocument = Object.create(null);
  if (!lookupOnly && page.length) {
    page.forEach(function(client) { ordersByDocument[client.document] = []; });
    listRows_('Ordenes_Pedido').forEach(function(row) {
      var bucket = ordersByDocument[String(row.Cedula_NIT || '').trim()];
      if (bucket) bucket.push(normalizeOrder_(row));
    });
  }
  var items = page.map(function(client) {
    if (!lookupOnly) return clientSummary_(client, ordersByDocument[client.document]);
    return {
      document: client.document, documentType: client.documentType, name: client.name,
      phone: client.phone, city: client.city, branch: client.branch, status: client.status
    };
  });
  return { items: items, total: matches.length, limit: limit };
}

function getClient_(payload, session) {
  requirePermission_(session, 'clientes.read');
  var document = String(payload && payload.document || '').trim();
  if (!document) throw appError_('CLIENT_DOCUMENT_REQUIRED', 'Falta la identificación del cliente.', 400);

  var key = document.toLowerCase();
  var matches = listRows_('Clientes').filter(function(row) {
    return String(row.Cedula_NIT || '').trim().toLowerCase() === key;
  });
  if (!matches.length) return null;
  if (matches.length > 1) throw appError_('CLIENT_DOCUMENT_AMBIGUOUS', 'Hay varias fichas con esta identificación. Revisa el duplicado antes de continuar.', 409);

  var client = normalizeClient_(matches[0]);
  if (payload.lookupOnly === true) return { client: {
    document: client.document, name: client.name, phone: client.phone, alternatePhone: client.alternatePhone,
    email: client.email, address: client.address, city: client.city
  } };
  document = client.document.trim();
  var orders = clientRelatedOrders_(document);
  var quotes = clientRelatedQuotes_(document);
  var payments = clientRelatedPayments_(document);
  var activeOrders = orders.filter(function(order) { return order.status !== 'ANULADA'; });

  return {
    client: client,
    orders: orders,
    quotes: quotes,
    payments: payments,
    summary: {
      orders: orders.length,
      activeOrders: activeOrders.length,
      quotes: quotes.length,
      paid: payments.reduce(function(total, payment) { return total + valueNumber_(payment.value); }, 0),
      balance: activeOrders.reduce(function(total, order) { return total + valueNumber_(order.balance); }, 0)
    }
  };
}
