package com.o2otravel.api.auth

import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.DbRole

/** The only way a request gets a DB actor: from the identity our own DB resolved at login, never from request input. */
fun CustomerUser.toActor(): Actor = Actor(DbRole.CUSTOMER, identity.userId)
