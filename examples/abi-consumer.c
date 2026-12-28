/* Native C ABI consumer for issue #33.
 * Compiled against the pinned pre-#77 header (1c2bf609e4a1308269148cd383f8402f525319e3)
 * and linked against the candidate library built from the checkout, proving the
 * current shared library stays link-compatible with older C consumers. */
#include "bloodframe.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    int32_t values[] = {3, -1, 4};
    uint8_t valid[] = {1, 0, 1};
    uint32_t ids[] = {0, 2}; /* gather rows 0 and 2 */

    /* Successful gather: returns 2, dst = {3, 4}, both validity flags set. */
    int32_t dst[2] = {-1, -1};
    uint8_t flags[2] = {0, 0};
    assert(bf_gather(values, 3, valid, 3, ids, 2, dst, 2, flags, 2) == 2);
    assert(dst[0] == 3 && dst[1] == 4);
    assert(flags[0] == 1 && flags[1] == 1);

    /* Undersized output: returns -1 and leaves both sentinel-filled outputs unchanged. */
    int32_t small_dst[1] = {0x7F};
    uint8_t small_flags[2] = {0x7F, 0x7F};
    assert(bf_gather(values, 3, valid, 3, ids, 2, small_dst, 1, small_flags, 2) == -1);
    assert(small_dst[0] == 0x7F);
    assert(small_flags[0] == 0x7F && small_flags[1] == 0x7F);

    printf("abi-consumer OK: gather rows {0,2} -> n=2 dst={3,4} flags={1,1}; undersized -> -1, sentinels unchanged\n");
    return 0;
}
