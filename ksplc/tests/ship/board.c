/* The firmware: one image linking two bare-metal parts built from KSPL, through their headers.
 * It runs on the host, so the suite sees each part work and a panic reach the motors' stop. */
#include <stdio.h>
#include <stdlib.h>

#include "motor.h"
#include "radio.h"

/* The port's own hook, one for every part of the image: it says that a part's panic asked it. */
ptrdiff_t kspl_panic_stack_words(ptrdiff_t sp, ptrdiff_t capacity) {
    (void)sp;
    (void)capacity;
    printf("board: a part asks for its stack\n");
    return 0;
}

static void stop_motors(void) {
    printf("board: motors off\n");
    fflush(stdout);
    exit(0);
}

int main(void) {
    const int32_t duties[2] = { 10, 20 };
    uint8_t name[16];
    ptrdiff_t len;
    motor_init(stop_motors);
    radio_init();
    len = motor_name(7, name, (ptrdiff_t)sizeof name);
    printf("board: %.*s, shared %d\n", (int)len, (const char *)name, (int)motor_shared(5));
    printf("board: radio 3 %s\n", radio_matches(3, (const uint8_t *)"radio 3", 7) ? "matches" : "differs");
    printf("board: duty %d\n", (int)motor_duty(duties, 2, 1));
    motor_duty(duties, 2, 2);
    printf("board: the panic returned\n");
    return 1;
}
