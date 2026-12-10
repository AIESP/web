// SPDX-License-Identifier: MIT
#ifndef STACKOMA_PROFILE_H
#define STACKOMA_PROFILE_H

#include "sdkconfig.h"

// The Workbench seed selects the simulator profile within its scoped source tree.
#if __has_include("stackoma-config.h")
#include "stackoma-config.h"
#endif

#endif
